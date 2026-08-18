import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError, isMissingColumnError } from "@/lib/supabase/errors";
import type { WorkspaceMemberRole } from "@/lib/workspace/types";
import { getWorkspaceMembers } from "@/lib/workspace/queries";
import { getInternalProjects } from "@/lib/internal-projects/queries";
import { canSeeAllConfidentialProjects } from "@/lib/internal-projects/permissions";
import { getClientProjects } from "@/lib/client-projects/queries";
import { canSeeAllConfidentialClientProjects } from "@/lib/client-projects/permissions";
import { PRIORITY_LABELS as CLIENT_PRIORITY_LABELS } from "@/lib/client-projects/types";
import {
  CLIENT_PROJECT_STATUS_LABELS,
  CLIENT_TASK_STATUS_LABELS,
  MILESTONE_STATUS_LABELS,
  DOCUMENT_STATUS_LABELS,
} from "@/lib/client-projects/types";
import { PROJECT_STATUS_LABELS, TASK_STATUS_LABELS } from "@/lib/internal-projects/types";
import { SUBSCRIPTION_STATUS_LABELS } from "@/lib/admin/types";
import { expandWithSynonyms } from "./synonyms";
import { sanitizeForIlike, computeRelevance, recencyBonus } from "./relevance";
import type { SearchFilters, SearchResultItem } from "./types";

const DEAL_STATUS_LABELS: Record<string, string> = { open: "Ouverte", won: "Gagnée", lost: "Perdue" };
const PROSPECT_STATUS_LABELS: Record<string, string> = { active: "Actif", inactive: "Inactif", lost: "Perdu" };

function orIlike(columns: string[], pattern: string): string {
  return columns.map((c) => `${c}.ilike.%${pattern}%`).join(",");
}

function buildPatterns(freeText: string): string[] {
  const terms = expandWithSynonyms(freeText).map(sanitizeForIlike).filter(Boolean);
  return terms.length > 0 ? terms : [sanitizeForIlike(freeText)];
}

type Ctx = {
  supabase: SupabaseClient;
  workspaceId: string;
  userId: string;
  role: WorkspaceMemberRole;
  freeText: string;
  patterns: string[];
  filters: SearchFilters;
  limit: number;
};

function typeAllowed(ctx: Ctx, type: SearchResultItem["entity_type"]) {
  return !ctx.filters.types || ctx.filters.types.length === 0 || ctx.filters.types.includes(type);
}

async function searchDeals(ctx: Ctx): Promise<SearchResultItem[]> {
  if (!typeAllowed(ctx, "deal")) return [];
  const results: SearchResultItem[] = [];
  for (const pattern of ctx.patterns) {
    const { data, error } = await ctx.supabase
      .from("deals")
      .select(
        "id, workspace_id, name, note, amount, currency, status, updated_at:created_at, owner:profiles!deals_owner_id_fkey(full_name, email), prospect:prospects!deals_prospect_id_fkey(first_name, last_name, company)"
      )
      .eq("workspace_id", ctx.workspaceId)
      .or(orIlike(["name", "note"], pattern))
      .limit(ctx.limit);
    if (error) {
      if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
      throw error;
    }
    for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
      const owner = Array.isArray(row.owner) ? row.owner[0] : row.owner;
      const prospect = Array.isArray(row.prospect) ? row.prospect[0] : row.prospect;
      const prospectName = prospect
        ? `${(prospect as Record<string, unknown>).first_name ?? ""} ${(prospect as Record<string, unknown>).last_name ?? ""}`.trim()
        : null;
      const company = (prospect as Record<string, unknown> | null)?.company as string | null | undefined;
      if (ctx.filters.client && !normalizedIncludes(company, ctx.filters.client) && !normalizedIncludes(prospectName, ctx.filters.client)) continue;
      const ownerName = (owner as Record<string, unknown> | null)?.full_name as string | undefined;
      if (ctx.filters.responsible && !normalizedIncludes(ownerName, ctx.filters.responsible)) continue;
      const status = row.status as string;
      if (ctx.filters.status && !normalizedIncludes(DEAL_STATUS_LABELS[status] ?? status, ctx.filters.status)) continue;
      results.push({
        id: row.id as string,
        workspace_id: row.workspace_id as string,
        entity_type: "deal",
        module: "crm",
        title: row.name as string,
        subtitle: [company, prospectName].filter(Boolean).join(" · ") || null,
        snippet: (row.note as string | null) ?? null,
        status: DEAL_STATUS_LABELS[status] ?? status,
        url: "/crm/affaires",
        updated_at: (row.updated_at as string | null) ?? null,
        relevance_score:
          computeRelevance(ctx.freeText, row.name as string, [company, prospectName, row.note as string | null], {
            recencyBonus: recencyBonus(row.updated_at as string | null),
            activeBonus: status === "open" ? 10 : 0,
          }),
        metadata: { responsible: ownerName ?? null, amount: (row.amount as number | null) ?? null, currency: (row.currency as string | null) ?? null },
      });
    }
  }
  return dedupe(results);
}

async function searchProspects(ctx: Ctx): Promise<SearchResultItem[]> {
  if (!typeAllowed(ctx, "prospect")) return [];
  const results: SearchResultItem[] = [];
  for (const pattern of ctx.patterns) {
    const { data, error } = await ctx.supabase
      .from("prospects")
      .select("id, workspace_id, first_name, last_name, company, email, phone, job_title, note, status, created_at, owner:profiles!prospects_owner_id_fkey(full_name)")
      .eq("workspace_id", ctx.workspaceId)
      .or(orIlike(["first_name", "last_name", "company", "email", "note"], pattern))
      .limit(ctx.limit);
    if (error) {
      if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
      throw error;
    }
    for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
      const owner = Array.isArray(row.owner) ? row.owner[0] : row.owner;
      const ownerName = (owner as Record<string, unknown> | null)?.full_name as string | undefined;
      const fullName = `${row.first_name} ${row.last_name}`.trim();
      const company = row.company as string | null;
      if (ctx.filters.client && !normalizedIncludes(company, ctx.filters.client)) continue;
      if (ctx.filters.responsible && !normalizedIncludes(ownerName, ctx.filters.responsible)) continue;
      const status = row.status as string;
      if (ctx.filters.status && !normalizedIncludes(PROSPECT_STATUS_LABELS[status] ?? status, ctx.filters.status)) continue;
      results.push({
        id: row.id as string,
        workspace_id: row.workspace_id as string,
        entity_type: "prospect",
        module: "crm",
        title: fullName,
        subtitle: [company, row.job_title as string | null].filter(Boolean).join(" · ") || null,
        snippet: (row.note as string | null) ?? (row.email as string | null),
        status: PROSPECT_STATUS_LABELS[status] ?? status,
        url: "/crm/prospects",
        updated_at: (row.created_at as string | null) ?? null,
        relevance_score: computeRelevance(ctx.freeText, fullName, [company, row.email as string | null, row.note as string | null], {
          recencyBonus: recencyBonus(row.created_at as string | null),
        }),
        metadata: { responsible: ownerName ?? null },
      });
    }
  }
  return dedupe(results);
}

async function searchClientProjects(ctx: Ctx): Promise<{ items: SearchResultItem[]; visibleIds: Set<string> }> {
  const canSeeAll = await canSeeAllConfidentialClientProjects(ctx.supabase, ctx.workspaceId, ctx.userId);
  const projects = await getClientProjects(ctx.supabase, ctx.workspaceId, ctx.userId, canSeeAll, { includeArchived: true });
  const visibleIds = new Set(projects.map((p) => p.id));
  if (!typeAllowed(ctx, "client_project")) return { items: [], visibleIds };

  const items: SearchResultItem[] = [];
  for (const q of ctx.patterns) {
    for (const p of projects) {
      const haystacks = [p.name, p.description, p.objective, p.expected_outcome];
      const score = computeRelevance(q, p.name, [p.description, p.objective, p.expected_outcome], {
        recencyBonus: recencyBonus(p.updated_at),
        activeBonus: p.status !== "archived" ? 10 : 0,
      });
      if (score === 0 || !haystacks.some((h) => h && normalizedIncludes(h, q))) continue;
      if (ctx.filters.status && !normalizedIncludes(CLIENT_PROJECT_STATUS_LABELS[p.status] ?? p.status, ctx.filters.status)) continue;
      items.push({
        id: p.id,
        workspace_id: p.workspace_id,
        entity_type: "client_project",
        module: "projets_clients",
        title: p.name,
        subtitle: CLIENT_PRIORITY_LABELS[p.priority],
        snippet: p.description ?? p.objective,
        status: CLIENT_PROJECT_STATUS_LABELS[p.status] ?? p.status,
        url: `/projets-clients/projets/${p.id}`,
        updated_at: p.updated_at,
        relevance_score: score,
        metadata: { dueDate: p.due_date },
      });
    }
  }
  return { items: dedupe(items), visibleIds };
}

async function searchClientTasksAndSub(ctx: Ctx, visibleProjectIds: Set<string>): Promise<SearchResultItem[]> {
  const wantTasks = typeAllowed(ctx, "client_task");
  const wantMilestones = typeAllowed(ctx, "client_milestone");
  const wantDocuments = typeAllowed(ctx, "client_document");
  if (!wantTasks && !wantMilestones && !wantDocuments) return [];
  if (visibleProjectIds.size === 0) return [];
  const projectIds = Array.from(visibleProjectIds);
  const results: SearchResultItem[] = [];

  if (wantTasks) {
    for (const pattern of ctx.patterns) {
      const { data, error } = await ctx.supabase
        .from("client_project_tasks")
        .select(
          "id, workspace_id, project_id, title, description, status, priority, due_date, updated_at, assignee:profiles!client_project_tasks_assignee_user_id_fkey(full_name), project:client_projects(name)"
        )
        .in("project_id", projectIds)
        .or(orIlike(["title", "description"], pattern))
        .limit(ctx.limit);
      if (error) {
        if (isMissingTableError(error.code) || isMissingColumnError(error.code)) break;
        throw error;
      }
      for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
        const assignee = Array.isArray(row.assignee) ? row.assignee[0] : row.assignee;
        const project = Array.isArray(row.project) ? row.project[0] : row.project;
        const assigneeName = (assignee as Record<string, unknown> | null)?.full_name as string | undefined;
        if (ctx.filters.responsible && !normalizedIncludes(assigneeName, ctx.filters.responsible)) continue;
        const status = row.status as string;
        if (ctx.filters.status && !normalizedIncludes(CLIENT_TASK_STATUS_LABELS[status as keyof typeof CLIENT_TASK_STATUS_LABELS] ?? status, ctx.filters.status)) continue;
        const projectName = (project as Record<string, unknown> | null)?.name as string | undefined;
        results.push({
          id: row.id as string,
          workspace_id: row.workspace_id as string,
          entity_type: "client_task",
          module: "projets_clients",
          title: row.title as string,
          subtitle: projectName ? `Projet client › ${projectName}` : null,
          snippet: (row.description as string | null) ?? null,
          status: CLIENT_TASK_STATUS_LABELS[status as keyof typeof CLIENT_TASK_STATUS_LABELS] ?? status,
          url: `/projets-clients/projets/${row.project_id}`,
          updated_at: (row.updated_at as string | null) ?? null,
          relevance_score: computeRelevance(ctx.freeText, row.title as string, [row.description as string | null, projectName], {
            recencyBonus: recencyBonus(row.updated_at as string | null),
            activeBonus: status !== "done" && status !== "cancelled" ? 10 : 0,
          }),
          metadata: { responsible: assigneeName ?? null, dueDate: (row.due_date as string | null) ?? null },
        });
      }
    }
  }

  if (wantMilestones) {
    for (const pattern of ctx.patterns) {
      const { data, error } = await ctx.supabase
        .from("client_project_milestones")
        .select("id, project_id, name, description, status, due_date, updated_at, project:client_projects(name)")
        .in("project_id", projectIds)
        .or(orIlike(["name", "description"], pattern))
        .limit(ctx.limit);
      if (error) {
        if (isMissingTableError(error.code) || isMissingColumnError(error.code)) break;
        throw error;
      }
      for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
        const project = Array.isArray(row.project) ? row.project[0] : row.project;
        const projectName = (project as Record<string, unknown> | null)?.name as string | undefined;
        const status = row.status as string;
        results.push({
          id: row.id as string,
          workspace_id: ctx.workspaceId,
          entity_type: "client_milestone",
          module: "projets_clients",
          title: row.name as string,
          subtitle: projectName ? `Projet client › ${projectName}` : null,
          snippet: (row.description as string | null) ?? null,
          status: MILESTONE_STATUS_LABELS[status as keyof typeof MILESTONE_STATUS_LABELS] ?? status,
          url: `/projets-clients/projets/${row.project_id}`,
          updated_at: (row.updated_at as string | null) ?? null,
          relevance_score: computeRelevance(ctx.freeText, row.name as string, [row.description as string | null, projectName], {
            recencyBonus: recencyBonus(row.updated_at as string | null),
          }),
          metadata: { dueDate: (row.due_date as string | null) ?? null },
        });
      }
    }
  }

  if (wantDocuments) {
    for (const pattern of ctx.patterns) {
      const { data, error } = await ctx.supabase
        .from("client_project_documents")
        .select("id, project_id, name, description, document_type, status, created_at, project:client_projects(name)")
        .in("project_id", projectIds)
        .or(orIlike(["name", "description"], pattern))
        .limit(ctx.limit);
      if (error) {
        if (isMissingTableError(error.code) || isMissingColumnError(error.code)) break;
        throw error;
      }
      for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
        const project = Array.isArray(row.project) ? row.project[0] : row.project;
        const projectName = (project as Record<string, unknown> | null)?.name as string | undefined;
        const status = row.status as string;
        results.push({
          id: row.id as string,
          workspace_id: ctx.workspaceId,
          entity_type: "client_document",
          module: "projets_clients",
          title: row.name as string,
          subtitle: projectName ? `Projet client › ${projectName}` : null,
          snippet: (row.description as string | null) ?? (row.document_type as string | null),
          status: DOCUMENT_STATUS_LABELS[status as keyof typeof DOCUMENT_STATUS_LABELS] ?? status,
          url: `/projets-clients/projets/${row.project_id}`,
          updated_at: (row.created_at as string | null) ?? null,
          relevance_score: computeRelevance(ctx.freeText, row.name as string, [row.description as string | null, projectName], {
            recencyBonus: recencyBonus(row.created_at as string | null),
          }),
          metadata: {},
        });
      }
    }
  }

  return dedupe(results);
}

async function searchInternalProjects(ctx: Ctx): Promise<{ items: SearchResultItem[]; visibleIds: Set<string> }> {
  const canSeeAll = canSeeAllConfidentialProjects(ctx.role);
  const projects = await getInternalProjects(ctx.supabase, ctx.workspaceId, ctx.userId, canSeeAll, { includeArchived: true });
  const visibleIds = new Set(projects.map((p) => p.id));
  if (!typeAllowed(ctx, "internal_project")) return { items: [], visibleIds };

  const items: SearchResultItem[] = [];
  for (const q of ctx.patterns) {
    for (const p of projects) {
      const haystacks = [p.name, p.description, p.objective, p.expected_outcome];
      if (!haystacks.some((h) => h && normalizedIncludes(h, q))) continue;
      if (ctx.filters.status && !normalizedIncludes(PROJECT_STATUS_LABELS[p.status] ?? p.status, ctx.filters.status)) continue;
      if (ctx.filters.responsible && !normalizedIncludes(p.dri?.full_name, ctx.filters.responsible)) continue;
      items.push({
        id: p.id,
        workspace_id: p.workspace_id,
        entity_type: "internal_project",
        module: "projets_internes",
        title: p.name,
        subtitle: p.dri?.full_name ? `DRI : ${p.dri.full_name}` : null,
        snippet: p.description ?? p.objective,
        status: PROJECT_STATUS_LABELS[p.status] ?? p.status,
        url: `/projets-internes/projets/${p.id}`,
        updated_at: p.updated_at,
        relevance_score: computeRelevance(ctx.freeText, p.name, [p.description, p.objective, p.dri?.full_name ?? null], {
          recencyBonus: recencyBonus(p.updated_at),
          activeBonus: p.status !== "archived" ? 10 : 0,
        }),
        metadata: { responsible: p.dri?.full_name ?? null, dueDate: p.due_date },
      });
    }
  }
  return { items: dedupe(items), visibleIds };
}

async function searchInternalTasks(ctx: Ctx, visibleProjectIds: Set<string>): Promise<SearchResultItem[]> {
  if (!typeAllowed(ctx, "internal_task")) return [];
  const results: SearchResultItem[] = [];
  for (const pattern of ctx.patterns) {
    const { data, error } = await ctx.supabase
      .from("internal_tasks")
      .select(
        "id, workspace_id, project_id, title, description, status, due_date, updated_at, created_by, assignee_user_id, assignee:profiles!internal_tasks_assignee_user_id_fkey(full_name), project:internal_projects(name)"
      )
      .eq("workspace_id", ctx.workspaceId)
      .or(orIlike(["title", "description"], pattern))
      .limit(ctx.limit * 2);
    if (error) {
      if (isMissingTableError(error.code) || isMissingColumnError(error.code)) break;
      throw error;
    }
    for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
      const projectId = row.project_id as string | null;
      // Tâche personnelle (sans projet) : visible seulement par son créateur
      // ou son responsable. Tâche de projet : visible seulement si le projet
      // l'est (même filtre de confidentialité que la liste de projets).
      const isPersonalAndMine = !projectId && (row.created_by === ctx.userId || row.assignee_user_id === ctx.userId);
      const isInVisibleProject = projectId && visibleProjectIds.has(projectId);
      if (!isPersonalAndMine && !isInVisibleProject) continue;

      const assignee = Array.isArray(row.assignee) ? row.assignee[0] : row.assignee;
      const project = Array.isArray(row.project) ? row.project[0] : row.project;
      const assigneeName = (assignee as Record<string, unknown> | null)?.full_name as string | undefined;
      if (ctx.filters.responsible && !normalizedIncludes(assigneeName, ctx.filters.responsible)) continue;
      const status = row.status as string;
      if (ctx.filters.status && !normalizedIncludes(TASK_STATUS_LABELS[status as keyof typeof TASK_STATUS_LABELS] ?? status, ctx.filters.status)) continue;
      const projectName = (project as Record<string, unknown> | null)?.name as string | undefined;
      results.push({
        id: row.id as string,
        workspace_id: row.workspace_id as string,
        entity_type: "internal_task",
        module: "projets_internes",
        title: row.title as string,
        subtitle: projectName ? `Projet interne › ${projectName}` : "Tâche personnelle",
        snippet: (row.description as string | null) ?? null,
        status: TASK_STATUS_LABELS[status as keyof typeof TASK_STATUS_LABELS] ?? status,
        url: projectId ? `/projets-internes/projets/${projectId}` : "/mon-travail/interne",
        updated_at: (row.updated_at as string | null) ?? null,
        relevance_score: computeRelevance(ctx.freeText, row.title as string, [row.description as string | null, projectName], {
          recencyBonus: recencyBonus(row.updated_at as string | null),
          activeBonus: status !== "done" && status !== "cancelled" ? 10 : 0,
        }),
        metadata: { responsible: assigneeName ?? null, dueDate: (row.due_date as string | null) ?? null },
      });
    }
  }
  return dedupe(results);
}

async function searchMeetings(ctx: Ctx): Promise<SearchResultItem[]> {
  if (!typeAllowed(ctx, "meeting")) return [];
  const results: SearchResultItem[] = [];
  for (const pattern of ctx.patterns) {
    const { data, error } = await ctx.supabase
      .from("communication_meetings")
      .select("id, workspace_id, title, summary, meeting_date, prospect_id, prospect:prospects(company, first_name, last_name)")
      .eq("workspace_id", ctx.workspaceId)
      .or(orIlike(["title", "summary"], pattern))
      .limit(ctx.limit);
    if (error) {
      if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
      throw error;
    }
    for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
      const prospect = Array.isArray(row.prospect) ? row.prospect[0] : row.prospect;
      const company = (prospect as Record<string, unknown> | null)?.company as string | undefined;
      if (ctx.filters.client && !normalizedIncludes(company, ctx.filters.client)) continue;
      results.push({
        id: row.id as string,
        workspace_id: row.workspace_id as string,
        entity_type: "meeting",
        module: "crm",
        title: row.title as string,
        subtitle: company ?? null,
        snippet: (row.summary as string | null) ?? null,
        status: null,
        url: "/crm/prospects",
        updated_at: (row.meeting_date as string | null) ?? null,
        relevance_score: computeRelevance(ctx.freeText, row.title as string, [row.summary as string | null, company ?? null], {
          recencyBonus: recencyBonus(row.meeting_date as string | null),
        }),
        metadata: {},
      });
    }
  }
  return dedupe(results);
}

async function searchSubscriptionsAndPayments(ctx: Ctx): Promise<SearchResultItem[]> {
  const results: SearchResultItem[] = [];
  if (typeAllowed(ctx, "subscription")) {
    for (const pattern of ctx.patterns) {
      const { data, error } = await ctx.supabase
        .from("subscriptions")
        .select("id, workspace_id, name, description, status, updated_at, client:prospects(company)")
        .eq("workspace_id", ctx.workspaceId)
        .or(orIlike(["name", "description"], pattern))
        .limit(ctx.limit);
      if (error) {
        if (isMissingTableError(error.code) || isMissingColumnError(error.code)) break;
        throw error;
      }
      for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
        const client = Array.isArray(row.client) ? row.client[0] : row.client;
        const clientName = (client as Record<string, unknown> | null)?.company as string | undefined;
        if (ctx.filters.client && !normalizedIncludes(clientName, ctx.filters.client)) continue;
        const status = row.status as string;
        if (ctx.filters.status && !normalizedIncludes(SUBSCRIPTION_STATUS_LABELS[status as keyof typeof SUBSCRIPTION_STATUS_LABELS] ?? status, ctx.filters.status)) continue;
        results.push({
          id: row.id as string,
          workspace_id: row.workspace_id as string,
          entity_type: "subscription",
          module: "admin",
          title: row.name as string,
          subtitle: clientName ?? null,
          snippet: (row.description as string | null) ?? null,
          status: SUBSCRIPTION_STATUS_LABELS[status as keyof typeof SUBSCRIPTION_STATUS_LABELS] ?? status,
          url: "/admin/abonnements",
          updated_at: (row.updated_at as string | null) ?? null,
          relevance_score: computeRelevance(ctx.freeText, row.name as string, [clientName ?? null, row.description as string | null], {
            recencyBonus: recencyBonus(row.updated_at as string | null),
          }),
          metadata: {},
        });
      }
    }
  }

  if (typeAllowed(ctx, "payment")) {
    for (const pattern of ctx.patterns) {
      const { data, error } = await ctx.supabase
        .from("payments")
        .select("id, workspace_id, reference, amount, comment, is_cancelled, created_at, payment_plan:payment_plans(prospect:prospects(company))")
        .eq("workspace_id", ctx.workspaceId)
        .or(orIlike(["reference", "comment"], pattern))
        .limit(ctx.limit);
      if (error) {
        if (isMissingTableError(error.code) || isMissingColumnError(error.code)) break;
        throw error;
      }
      for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
        const plan = (Array.isArray(row.payment_plan) ? row.payment_plan[0] : row.payment_plan) as Record<string, unknown> | null;
        const planProspect = plan?.prospect as Record<string, unknown> | Record<string, unknown>[] | null | undefined;
        const prospect = Array.isArray(planProspect) ? planProspect[0] : planProspect;
        const clientName = (prospect as Record<string, unknown> | null)?.company as string | undefined;
        if (ctx.filters.client && !normalizedIncludes(clientName, ctx.filters.client)) continue;
        const isCancelled = row.is_cancelled as boolean;
        if (ctx.filters.status && !normalizedIncludes(isCancelled ? "Annulé" : "Reçu", ctx.filters.status)) continue;
        results.push({
          id: row.id as string,
          workspace_id: row.workspace_id as string,
          entity_type: "payment",
          module: "admin",
          title: (row.reference as string) || "Paiement",
          subtitle: clientName ?? null,
          snippet: (row.comment as string | null) ?? null,
          status: isCancelled ? "Annulé" : "Reçu",
          url: "/admin/paiements",
          updated_at: (row.created_at as string | null) ?? null,
          relevance_score: computeRelevance(ctx.freeText, (row.reference as string) || "", [clientName ?? null, row.comment as string | null], {
            recencyBonus: recencyBonus(row.created_at as string | null),
          }),
          metadata: { amount: (row.amount as number | null) ?? null },
        });
      }
    }
  }

  return dedupe(results);
}

async function searchUsers(ctx: Ctx): Promise<SearchResultItem[]> {
  if (!typeAllowed(ctx, "user")) return [];
  const members = await getWorkspaceMembers(ctx.supabase, ctx.workspaceId);
  const items: SearchResultItem[] = [];
  for (const q of ctx.patterns) {
    for (const m of members) {
      const name = m.profile?.full_name ?? m.profile?.email ?? "";
      if (!normalizedIncludes(name, q) && !normalizedIncludes(m.profile?.email, q)) continue;
      items.push({
        id: m.user_id,
        workspace_id: m.workspace_id,
        entity_type: "user",
        module: "parametres",
        title: name,
        subtitle: m.role,
        snippet: m.profile?.email ?? null,
        status: m.status,
        url: "/parametres/membres",
        updated_at: null,
        relevance_score: computeRelevance(ctx.freeText, name, [m.profile?.email ?? null]),
        metadata: {},
      });
    }
  }
  return dedupe(items);
}

function normalizedIncludes(haystack: string | null | undefined, needle: string): boolean {
  if (!haystack) return false;
  return haystack
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .includes(needle.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase());
}

function dedupe(items: SearchResultItem[]): SearchResultItem[] {
  const seen = new Map<string, SearchResultItem>();
  for (const item of items) {
    const key = `${item.entity_type}:${item.id}`;
    const existing = seen.get(key);
    if (!existing || item.relevance_score > existing.relevance_score) seen.set(key, item);
  }
  return Array.from(seen.values());
}

export async function globalSearch(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string,
  role: WorkspaceMemberRole,
  freeText: string,
  filters: SearchFilters,
  limit = 40
): Promise<SearchResultItem[]> {
  if (freeText.trim().length < 2) return [];

  const ctx: Ctx = {
    supabase,
    workspaceId,
    userId,
    role,
    freeText,
    patterns: buildPatterns(freeText),
    filters,
    limit,
  };

  const [dealsRes, prospectsRes, clientProjectsRes, internalProjectsRes, meetingsRes, adminRes, usersRes] = await Promise.all([
    searchDeals(ctx),
    searchProspects(ctx),
    searchClientProjects(ctx),
    searchInternalProjects(ctx),
    searchMeetings(ctx),
    searchSubscriptionsAndPayments(ctx),
    searchUsers(ctx),
  ]);

  const [clientTasksRes, internalTasksRes] = await Promise.all([
    searchClientTasksAndSub(ctx, clientProjectsRes.visibleIds),
    searchInternalTasks(ctx, internalProjectsRes.visibleIds),
  ]);

  const all = [
    ...dealsRes,
    ...prospectsRes,
    ...clientProjectsRes.items,
    ...clientTasksRes,
    ...internalProjectsRes.items,
    ...internalTasksRes,
    ...meetingsRes,
    ...adminRes,
    ...usersRes,
  ];

  return all.sort((a, b) => b.relevance_score - a.relevance_score);
}
