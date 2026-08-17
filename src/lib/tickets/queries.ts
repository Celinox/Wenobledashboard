import type { SupabaseClient } from "@supabase/supabase-js";
import type { MessageType, SupportTicket, SupportTicketAttachment, SupportTicketMessage, SupportTicketStatusHistoryEntry, TicketViewer } from "./types";

const TICKET_COLUMNS =
  "id, workspace_id, number, client_project_id, company_prospect_id, requester_portal_user_id, subject, description, type, visibility_scope, priority_client, priority_internal, internal_status, assignee_user_id, first_response_at, resolved_at, closed_at, reopened_at, client_last_read_at, wenoble_last_read_at, created_at, updated_at";
// Colonnes allégées pour les vues liste/Kanban (jamais affichées : le corps
// complet de la description, potentiellement volumineux) — le détail
// (`getTicketById`) reste seul à charger `description` (faille de
// performance corrigée, cf. audit).
const TICKET_LIST_COLUMNS =
  "id, workspace_id, number, client_project_id, company_prospect_id, requester_portal_user_id, subject, type, visibility_scope, priority_client, priority_internal, internal_status, assignee_user_id, first_response_at, resolved_at, closed_at, reopened_at, client_last_read_at, wenoble_last_read_at, created_at, updated_at";

function unwrap<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

async function enrichTickets(supabase: SupabaseClient, tickets: SupportTicket[]): Promise<SupportTicket[]> {
  if (tickets.length === 0) return tickets;
  const assigneeIds = [...new Set(tickets.map((t) => t.assignee_user_id).filter((v): v is string => !!v))];
  const projectIds = [...new Set(tickets.map((t) => t.client_project_id).filter((v): v is string => !!v))];
  const companyIds = [...new Set(tickets.map((t) => t.company_prospect_id).filter((v): v is string => !!v))];
  const requesterIds = [...new Set(tickets.map((t) => t.requester_portal_user_id).filter((v): v is string => !!v))];

  const [assignees, projects, companies, requesters] = await Promise.all([
    assigneeIds.length ? supabase.from("profiles").select("id, full_name").in("id", assigneeIds) : Promise.resolve({ data: [] }),
    projectIds.length ? supabase.from("client_projects").select("id, name").in("id", projectIds) : Promise.resolve({ data: [] }),
    companyIds.length ? supabase.from("prospects").select("id, company, first_name, last_name").in("id", companyIds) : Promise.resolve({ data: [] }),
    requesterIds.length ? supabase.from("portal_users").select("id, first_name, last_name").in("id", requesterIds) : Promise.resolve({ data: [] }),
  ]);

  const assigneeMap = new Map((assignees.data ?? []).map((a: { id: string; full_name?: string | null }) => [a.id, a.full_name ?? null]));
  const projectMap = new Map((projects.data ?? []).map((p: { id: string; name: string }) => [p.id, p.name]));
  const companyMap = new Map(
    (companies.data ?? []).map((c: { id: string; company: string | null; first_name: string; last_name: string }) => [c.id, c.company || `${c.first_name} ${c.last_name}`])
  );
  const requesterMap = new Map((requesters.data ?? []).map((r: { id: string; first_name: string | null; last_name: string | null }) => [r.id, `${r.first_name ?? ""} ${r.last_name ?? ""}`.trim() || "Client"]));

  return tickets.map((t) => ({
    ...t,
    assignee_name: t.assignee_user_id ? (assigneeMap.get(t.assignee_user_id) ?? null) : null,
    project_name: t.client_project_id ? (projectMap.get(t.client_project_id) ?? null) : null,
    company_name: t.company_prospect_id ? (companyMap.get(t.company_prospect_id) ?? null) : null,
    requester_name: t.requester_portal_user_id ? (requesterMap.get(t.requester_portal_user_id) ?? null) : null,
  }));
}

/**
 * Un seul ticket en base, deux niveaux de lecture selon `viewer` — c'est ici
 * (et seulement ici) que la visibilité est tranchée, jamais dans un
 * composant React. Un lecteur portail hors périmètre reçoit `null`
 * (indiscernable d'un ticket inexistant, jamais un message d'erreur qui
 * confirmerait l'existence d'un ticket d'un autre client).
 */
export async function getTicketById(supabase: SupabaseClient, ticketId: string, viewer: TicketViewer): Promise<SupportTicket | null> {
  const { data } = await supabase.from("support_tickets").select(TICKET_COLUMNS).eq("id", ticketId).maybeSingle();
  if (!data) return null;
  const ticket = data as SupportTicket;

  if (viewer.kind === "portal") {
    const allowed = await portalCanViewTicket(supabase, ticket, viewer.portalUserId);
    if (!allowed) return null;
  } else if (ticket.workspace_id !== viewer.workspaceId) {
    // Un membre interne du workspace A ne doit jamais pouvoir lire/agir sur
    // un ticket du workspace B en devinant son UUID (faille corrigée —
    // audit sécurité). Même réponse `null` que le cas "ticket inexistant"
    // pour ne rien révéler.
    return null;
  }

  const [enriched] = await enrichTickets(supabase, [ticket]);
  return enriched;
}

async function portalCanViewTicket(supabase: SupabaseClient, ticket: SupportTicket, portalUserId: string): Promise<boolean> {
  if (ticket.requester_portal_user_id === portalUserId) return true;
  if (ticket.visibility_scope !== "organization" || !ticket.company_prospect_id) return false;
  const { data } = await supabase
    .from("client_project_portal_members")
    .select("id")
    .eq("portal_user_id", portalUserId)
    .eq("company_id", ticket.company_prospect_id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  return !!data;
}

export type PortalTicketContext = {
  workspaceId: string | null;
  companyProspectId: string | null;
  projects: { id: string; name: string; workspaceId: string; companyProspectId: string | null }[];
};

/** Dérive le workspace/l'entreprise cliente d'un contact portail à partir de ses adhésions actives — un contact portail n'a pas de workspace_id direct (cf. src/lib/portal/session.ts). */
export async function getPortalTicketContext(supabase: SupabaseClient, portalUserId: string): Promise<PortalTicketContext> {
  const { data: memberships } = await supabase
    .from("client_project_portal_members")
    .select("workspace_id, company_id, project_id, project:client_projects(id, name)")
    .eq("portal_user_id", portalUserId)
    .eq("status", "active");

  const rows = memberships ?? [];
  const projects = rows
    .map((m) => {
      const project = unwrap(m.project as { id: string; name: string } | { id: string; name: string }[] | null);
      if (!project) return null;
      return { id: project.id, name: project.name, workspaceId: m.workspace_id as string, companyProspectId: (m.company_id as string | null) ?? null };
    })
    .filter((p): p is { id: string; name: string; workspaceId: string; companyProspectId: string | null } => !!p);

  const distinctWorkspaces = [...new Set(rows.map((m) => m.workspace_id as string))];
  const workspaceId = distinctWorkspaces.length === 1 ? distinctWorkspaces[0] : null;
  const companyProspectId = rows.find((m) => m.company_id)?.company_id ?? null;

  return { workspaceId, companyProspectId: (companyProspectId as string | null) ?? null, projects };
}

/** Liste des tickets visibles par un contact portail — les siens + ceux de son organisation en visibilité "organization". */
export async function listPortalTickets(supabase: SupabaseClient, portalUserId: string): Promise<SupportTicket[]> {
  const { data: companyRows } = await supabase
    .from("client_project_portal_members")
    .select("company_id")
    .eq("portal_user_id", portalUserId)
    .eq("status", "active")
    .not("company_id", "is", null);
  const companyIds = [...new Set((companyRows ?? []).map((r) => r.company_id as string))];

  let query = supabase.from("support_tickets").select(TICKET_COLUMNS).order("created_at", { ascending: false });
  if (companyIds.length > 0) {
    query = query.or(`requester_portal_user_id.eq.${portalUserId},and(visibility_scope.eq.organization,company_prospect_id.in.(${companyIds.join(",")}))`);
  } else {
    query = query.eq("requester_portal_user_id", portalUserId);
  }
  const { data } = await query;
  return enrichTickets(supabase, (data ?? []) as SupportTicket[]);
}

export type WorkspaceTicketFilters = {
  assigneeUserId?: string | "unassigned";
  internalStatus?: string;
  priorityInternal?: string;
  type?: string;
  projectId?: string;
  companyProspectId?: string;
  // Vue Kanban : les tickets "Fermé" n'ont jamais de colonne (cf.
  // KANBAN_STATUSES côté UI) — inutile de les charger dans ce cas (faille
  // de performance corrigée, cf. audit).
  excludeClosed?: boolean;
};

export async function listWorkspaceTickets(supabase: SupabaseClient, workspaceId: string, filters?: WorkspaceTicketFilters): Promise<SupportTicket[]> {
  let query = supabase.from("support_tickets").select(TICKET_LIST_COLUMNS).eq("workspace_id", workspaceId).order("created_at", { ascending: false });
  if (filters?.assigneeUserId === "unassigned") query = query.is("assignee_user_id", null);
  else if (filters?.assigneeUserId) query = query.eq("assignee_user_id", filters.assigneeUserId);
  if (filters?.internalStatus) query = query.eq("internal_status", filters.internalStatus);
  if (filters?.priorityInternal) query = query.eq("priority_internal", filters.priorityInternal);
  if (filters?.type) query = query.eq("type", filters.type);
  if (filters?.projectId) query = query.eq("client_project_id", filters.projectId);
  if (filters?.companyProspectId) query = query.eq("company_prospect_id", filters.companyProspectId);
  if (filters?.excludeClosed) query = query.neq("internal_status", "ferme");

  const { data } = await query;
  return enrichTickets(supabase, (data ?? []) as SupportTicket[]);
}

async function enrichMessageAuthors(supabase: SupabaseClient, messages: Array<Record<string, unknown>>): Promise<Map<string, string>> {
  const portalUserIds = [...new Set(messages.map((m) => m.author_portal_user_id as string | null).filter((v): v is string => !!v))];
  const userIds = [...new Set(messages.map((m) => m.author_user_id as string | null).filter((v): v is string => !!v))];
  const [portalUsers, users] = await Promise.all([
    portalUserIds.length ? supabase.from("portal_users").select("id, first_name, last_name").in("id", portalUserIds) : Promise.resolve({ data: [] }),
    userIds.length ? supabase.from("profiles").select("id, full_name").in("id", userIds) : Promise.resolve({ data: [] }),
  ]);
  const names = new Map<string, string>();
  for (const p of portalUsers.data ?? []) names.set(`portal:${p.id}`, `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || "Client");
  for (const u of users.data ?? []) names.set(`user:${u.id}`, u.full_name ?? "Wenoble");
  return names;
}

/** Messages d'un ticket — un lecteur portail ne reçoit jamais les notes internes (filtrage ici, jamais côté client). */
export async function getTicketMessages(supabase: SupabaseClient, ticketId: string, viewer: TicketViewer): Promise<SupportTicketMessage[]> {
  let query = supabase
    .from("support_ticket_messages")
    .select("id, ticket_id, author_type, author_portal_user_id, author_user_id, message_type, body, created_at")
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: true });
  if (viewer.kind === "portal") query = query.eq("message_type", "client_reply" satisfies MessageType);

  const { data: messages } = await query;
  const rows = messages ?? [];
  if (rows.length === 0) return [];

  const [names, { data: attachments }] = await Promise.all([
    enrichMessageAuthors(supabase, rows),
    supabase
      .from("support_ticket_attachments")
      .select("id, ticket_id, message_id, file_name, storage_path, mime_type, size_bytes, uploaded_by_type, created_at")
      .eq("ticket_id", ticketId),
  ]);

  const attachmentsByMessage = new Map<string, SupportTicketAttachment[]>();
  for (const a of (attachments ?? []) as SupportTicketAttachment[]) {
    if (!a.message_id) continue;
    if (!attachmentsByMessage.has(a.message_id)) attachmentsByMessage.set(a.message_id, []);
    attachmentsByMessage.get(a.message_id)!.push(a);
  }

  return rows.map((m) => ({
    id: m.id as string,
    ticket_id: m.ticket_id as string,
    author_type: m.author_type as SupportTicketMessage["author_type"],
    author_portal_user_id: m.author_portal_user_id as string | null,
    author_user_id: m.author_user_id as string | null,
    author_name: names.get(m.author_type === "portal_user" ? `portal:${m.author_portal_user_id}` : `user:${m.author_user_id}`) ?? "—",
    message_type: m.message_type as MessageType,
    body: m.body as string,
    created_at: m.created_at as string,
    attachments: attachmentsByMessage.get(m.id as string) ?? [],
  }));
}

/** Jamais exposé au portail — appelé uniquement depuis les pages internes. */
export async function getTicketStatusHistory(supabase: SupabaseClient, ticketId: string): Promise<SupportTicketStatusHistoryEntry[]> {
  const { data } = await supabase
    .from("support_ticket_status_history")
    .select("id, ticket_id, field, old_value, new_value, changed_by_user_id, created_at")
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: true });
  const rows = (data ?? []) as SupportTicketStatusHistoryEntry[];
  if (rows.length === 0) return rows;

  const userIds = [...new Set(rows.map((r) => r.changed_by_user_id).filter((v): v is string => !!v))];
  const { data: users } = userIds.length ? await supabase.from("profiles").select("id, full_name").in("id", userIds) : { data: [] };
  const nameMap = new Map((users ?? []).map((u: { id: string; full_name?: string | null }) => [u.id, u.full_name ?? null]));
  return rows.map((r) => ({ ...r, changed_by_name: r.changed_by_user_id ? (nameMap.get(r.changed_by_user_id) ?? null) : null }));
}

export async function getWorkspaceMembersForAssignment(supabase: SupabaseClient, workspaceId: string): Promise<{ id: string; full_name: string | null }[]> {
  const { data } = await supabase
    .from("workspace_members")
    .select("user_id, profile:profiles(id, full_name)")
    .eq("workspace_id", workspaceId)
    .eq("status", "active");
  return (data ?? [])
    .map((m) => unwrap(m.profile as { id: string; full_name: string | null } | { id: string; full_name: string | null }[] | null))
    .filter((p): p is { id: string; full_name: string | null } => !!p);
}
