"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requirePortalSession } from "@/lib/portal/session";
import { getActiveWorkspaceSession } from "@/lib/workspace/session";
import { requireTicketWorkspaceAccess } from "./permissions";
import { getPortalTicketContext, getTicketById } from "./queries";
import type { MessageType, TicketInternalStatus, TicketPriorityClient, TicketPriorityInternal, TicketType, TicketViewer } from "./types";

const ALLOWED_TYPES: TicketType[] = ["demande", "modification", "bug", "question", "incident", "autre"];
const ALLOWED_PRIORITY_CLIENT: TicketPriorityClient[] = ["normale", "importante", "urgente"];
const ALLOWED_PRIORITY_INTERNAL: TicketPriorityInternal[] = ["faible", "normale", "haute", "urgente"];
const ALLOWED_INTERNAL_STATUS: TicketInternalStatus[] = ["nouveau", "a_qualifier", "planifie", "en_cours", "bloque", "en_attente_client", "a_verifier", "termine", "ferme"];

const BUCKET = "support-ticket-files";
const MAX_FILE_SIZE = 26_214_400; // 25 Mo, même limite que client-project-files

function revalidateTicketPaths(ticketId?: string) {
  revalidatePath("/portal/tickets");
  revalidatePath("/support");
  if (ticketId) {
    revalidatePath(`/portal/tickets/${ticketId}`);
    revalidatePath(`/support/${ticketId}`);
  }
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function uploadAttachment(
  supabase: SupabaseClient,
  workspaceId: string,
  ticketId: string,
  messageId: string | null,
  file: File,
  uploader: { type: "portal_user" | "user"; id: string }
): Promise<{ error: string } | { success: true }> {
  if (file.size > MAX_FILE_SIZE) return { error: `${file.name} dépasse la taille maximale de 25 Mo.` };
  const path = `${workspaceId}/${ticketId}/${Date.now()}-${sanitizeFileName(file.name)}`;
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return { error: uploadError.message };

  const { error: insertError } = await supabase.from("support_ticket_attachments").insert({
    ticket_id: ticketId,
    message_id: messageId,
    workspace_id: workspaceId,
    file_name: file.name,
    storage_path: path,
    mime_type: file.type || "application/octet-stream",
    size_bytes: file.size,
    uploaded_by_type: uploader.type,
    uploaded_by_portal_user_id: uploader.type === "portal_user" ? uploader.id : null,
    uploaded_by_user_id: uploader.type === "user" ? uploader.id : null,
  });
  if (insertError) {
    await supabase.storage.from(BUCKET).remove([path]);
    return { error: insertError.message };
  }
  return { success: true };
}

/**
 * Création atomique côté client (§45 du brief) : ticket → premier message
 * (la description devient le premier élément de la timeline) → pièces
 * jointes → cas d'échec = suppression du ticket (cascade sur messages et
 * pièces jointes déjà créées). Le client Supabase de ce projet (clé
 * anon, sans service_role) ne permet pas de transaction multi-requêtes
 * réelle — on retombe donc, comme le reste du projet (cf. upload
 * client-projects), sur une séquence avec nettoyage explicite en cas
 * d'échec plutôt qu'un BEGIN/COMMIT.
 */
export async function createTicket(formData: FormData): Promise<{ error: string } | { success: true; ticketId: string; number: number }> {
  const subject = String(formData.get("subject") ?? "").trim();
  const type = String(formData.get("type") ?? "demande") as TicketType;
  const description = String(formData.get("description") ?? "").trim();
  const projectId = String(formData.get("projectId") ?? "") || null;
  const priorityClientRaw = String(formData.get("priorityClient") ?? "") || null;
  const visibilityScope = formData.get("visibilityScope") === "organization" ? "organization" : "personal";
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);

  if (!subject) return { error: "L'objet est requis." };
  if (!description) return { error: "La description est requise." };
  if (!ALLOWED_TYPES.includes(type)) return { error: "Type de demande invalide." };
  const priorityClient = priorityClientRaw && ALLOWED_PRIORITY_CLIENT.includes(priorityClientRaw as TicketPriorityClient) ? (priorityClientRaw as TicketPriorityClient) : null;

  const { supabase, portalUser } = await requirePortalSession();
  const context = await getPortalTicketContext(supabase, portalUser.id);

  const project = projectId ? context.projects.find((p) => p.id === projectId) : null;
  const workspaceId = project?.workspaceId ?? context.workspaceId;
  if (!workspaceId) return { error: "Sélectionne le projet concerné pour continuer — plusieurs espaces sont associés à ton compte." };
  const companyProspectId = project?.companyProspectId ?? context.companyProspectId;

  const { data: numberResult, error: numberError } = await supabase.rpc("next_support_ticket_number", { p_workspace_id: workspaceId });
  if (numberError) return { error: numberError.message };

  const { data: ticket, error: ticketError } = await supabase
    .from("support_tickets")
    .insert({
      workspace_id: workspaceId,
      number: numberResult as number,
      client_project_id: project?.id ?? null,
      company_prospect_id: companyProspectId,
      requester_portal_user_id: portalUser.id,
      created_by_portal_user_id: portalUser.id,
      subject,
      description,
      type,
      visibility_scope: visibilityScope,
      priority_client: priorityClient,
    })
    .select("id, number")
    .single();
  if (ticketError || !ticket) return { error: ticketError?.message ?? "Création impossible." };

  const { data: message, error: messageError } = await supabase
    .from("support_ticket_messages")
    .insert({
      ticket_id: ticket.id,
      workspace_id: workspaceId,
      author_type: "portal_user",
      author_portal_user_id: portalUser.id,
      message_type: "client_reply" satisfies MessageType,
      body: description,
    })
    .select("id")
    .single();
  if (messageError || !message) {
    await supabase.from("support_tickets").delete().eq("id", ticket.id);
    return { error: messageError?.message ?? "Création impossible." };
  }

  for (const file of files) {
    const result = await uploadAttachment(supabase, workspaceId, ticket.id, message.id, file, { type: "portal_user", id: portalUser.id });
    if ("error" in result) {
      await supabase.from("support_tickets").delete().eq("id", ticket.id);
      return { error: `Échec de l'envoi de "${file.name}" : ${result.error}` };
    }
  }

  revalidateTicketPaths(ticket.id);
  return { success: true, ticketId: ticket.id, number: ticket.number as number };
}

/**
 * Appelée par les deux parcours (portail/interne) — jamais de try/catch
 * autour d'un helper qui redirige (`requireActiveWorkspace()` appelle
 * `redirect()`, qui lève un signal spécial Next.js ; le catcher casserait
 * silencieusement la redirection). On utilise donc la variante non
 * redirigeante `getActiveWorkspaceSession()` pour tester "est-ce un membre
 * interne ?" sans effet de bord, et seulement si non, on tente la session
 * portail (qui, elle, peut légitimement rediriger vers /portal/login).
 */
async function resolveViewer(): Promise<{ viewer: TicketViewer; supabase: SupabaseClient; workspaceId?: string }> {
  const internalSession = await getActiveWorkspaceSession();
  if (internalSession) {
    return {
      viewer: { kind: "internal", userId: internalSession.user.id, workspaceId: internalSession.workspace.id },
      supabase: internalSession.supabase,
      workspaceId: internalSession.workspace.id,
    };
  }
  const { supabase, portalUser } = await requirePortalSession();
  return { viewer: { kind: "portal", portalUserId: portalUser.id }, supabase };
}

/**
 * Poste un message sur un ticket — un contact portail ne peut jamais
 * envoyer `internal_note` (le formulaire portail n'expose même pas le
 * choix, mais on revérifie ici : jamais faire confiance au seul
 * client). Le CHECK constraint en base (migration 0052) est la dernière
 * ligne de défense si ce contrôle applicatif était contourné.
 */
export async function postTicketMessage(formData: FormData): Promise<{ error: string } | { success: true }> {
  const ticketId = String(formData.get("ticketId") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  const requestedMessageType = String(formData.get("messageType") ?? "client_reply");
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!ticketId || !body) return { error: "Message vide." };

  const { viewer, supabase } = await resolveViewer();
  const ticket = await getTicketById(supabase, ticketId, viewer);
  if (!ticket) return { error: "Ticket introuvable." };

  const messageType: MessageType = viewer.kind === "portal" ? "client_reply" : requestedMessageType === "internal_note" ? "internal_note" : "client_reply";

  const insertPayload =
    viewer.kind === "portal"
      ? { author_type: "portal_user" as const, author_portal_user_id: viewer.portalUserId, author_user_id: null }
      : { author_type: "user" as const, author_user_id: viewer.userId, author_portal_user_id: null };

  const { data: message, error: messageError } = await supabase
    .from("support_ticket_messages")
    .insert({ ticket_id: ticketId, workspace_id: ticket.workspace_id, message_type: messageType, body, ...insertPayload })
    .select("id")
    .single();
  if (messageError || !message) return { error: messageError?.message ?? "Envoi impossible." };

  for (const file of files) {
    const uploader = viewer.kind === "portal" ? { type: "portal_user" as const, id: viewer.portalUserId } : { type: "user" as const, id: viewer.userId };
    const result = await uploadAttachment(supabase, ticket.workspace_id, ticketId, message.id, file, uploader);
    if ("error" in result) return { error: `Message envoyé, mais l'envoi de "${file.name}" a échoué : ${result.error}` };
  }

  // Premier message côté Wenoble sur un ticket qui n'en a pas encore reçu — horodate la première réponse (métrique SLA future, cf. §30).
  if (viewer.kind === "internal" && messageType === "client_reply" && !ticket.first_response_at) {
    await supabase.from("support_tickets").update({ first_response_at: new Date().toISOString() }).eq("id", ticketId);
  }

  revalidateTicketPaths(ticketId);
  return { success: true };
}

async function recordHistory(supabase: SupabaseClient, ticketId: string, workspaceId: string, field: "status" | "priority" | "assignee", oldValue: string | null, newValue: string | null, userId: string) {
  await supabase.from("support_ticket_status_history").insert({ ticket_id: ticketId, workspace_id: workspaceId, field, old_value: oldValue, new_value: newValue, changed_by_user_id: userId });
}

export async function updateTicketStatus(formData: FormData): Promise<{ error: string } | { success: true }> {
  const ticketId = String(formData.get("ticketId") ?? "");
  const nextStatus = String(formData.get("status") ?? "") as TicketInternalStatus;
  if (!ticketId || !ALLOWED_INTERNAL_STATUS.includes(nextStatus)) return { error: "Statut invalide." };

  const { supabase, workspace, user } = await requireTicketWorkspaceAccess();
  const { data: ticket } = await supabase.from("support_tickets").select("internal_status, workspace_id").eq("id", ticketId).eq("workspace_id", workspace.id).maybeSingle();
  if (!ticket) return { error: "Ticket introuvable." };

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { internal_status: nextStatus };
  if ((nextStatus === "termine" || nextStatus === "ferme") && !["termine", "ferme"].includes(ticket.internal_status)) patch.resolved_at = now;
  if (nextStatus === "ferme") patch.closed_at = now;
  if (!["termine", "ferme"].includes(nextStatus) && ["termine", "ferme"].includes(ticket.internal_status)) patch.reopened_at = now;

  const { error } = await supabase.from("support_tickets").update(patch).eq("id", ticketId);
  if (error) return { error: error.message };

  await recordHistory(supabase, ticketId, workspace.id, "status", ticket.internal_status, nextStatus, user.id);
  revalidateTicketPaths(ticketId);
  return { success: true };
}

export async function assignTicket(formData: FormData): Promise<{ error: string } | { success: true }> {
  const ticketId = String(formData.get("ticketId") ?? "");
  const assigneeUserId = String(formData.get("assigneeUserId") ?? "") || null;
  if (!ticketId) return { error: "Ticket invalide." };

  const { supabase, workspace, user } = await requireTicketWorkspaceAccess();
  const { data: ticket } = await supabase.from("support_tickets").select("assignee_user_id").eq("id", ticketId).eq("workspace_id", workspace.id).maybeSingle();
  if (!ticket) return { error: "Ticket introuvable." };

  const { error } = await supabase.from("support_tickets").update({ assignee_user_id: assigneeUserId }).eq("id", ticketId);
  if (error) return { error: error.message };

  await recordHistory(supabase, ticketId, workspace.id, "assignee", ticket.assignee_user_id, assigneeUserId, user.id);
  revalidateTicketPaths(ticketId);
  return { success: true };
}

export async function updateTicketPriority(formData: FormData): Promise<{ error: string } | { success: true }> {
  const ticketId = String(formData.get("ticketId") ?? "");
  const priority = String(formData.get("priorityInternal") ?? "") as TicketPriorityInternal;
  if (!ticketId || !ALLOWED_PRIORITY_INTERNAL.includes(priority)) return { error: "Priorité invalide." };

  const { supabase, workspace, user } = await requireTicketWorkspaceAccess();
  const { data: ticket } = await supabase.from("support_tickets").select("priority_internal").eq("id", ticketId).eq("workspace_id", workspace.id).maybeSingle();
  if (!ticket) return { error: "Ticket introuvable." };

  const { error } = await supabase.from("support_tickets").update({ priority_internal: priority }).eq("id", ticketId);
  if (error) return { error: error.message };

  await recordHistory(supabase, ticketId, workspace.id, "priority", ticket.priority_internal, priority, user.id);
  revalidateTicketPaths(ticketId);
  return { success: true };
}

export async function downloadTicketAttachmentUrl(attachmentId: string): Promise<{ error: string } | { url: string } > {
  const { viewer, supabase } = await resolveViewer();
  const { data: attachment } = await supabase.from("support_ticket_attachments").select("id, ticket_id, storage_path").eq("id", attachmentId).maybeSingle();
  if (!attachment) return { error: "Fichier introuvable." };

  const ticket = await getTicketById(supabase, attachment.ticket_id, viewer);
  if (!ticket) return { error: "Fichier introuvable." };

  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(attachment.storage_path, 60);
  if (error || !data) return { error: error?.message ?? "Téléchargement impossible." };
  return { url: data.signedUrl };
}
