"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { requirePermission } from "@/lib/permissions/service";
import { logAudit } from "@/lib/audit/service";
import type { PortalMemberRole, PortalStatus, PortalTone } from "./types";
import {
  getPortalDocuments,
  getPortalMilestones,
  getPortalProjectOverview,
  getPortalTasks,
  getPortalTimeline,
} from "./portal-queries";
import { getApprovals } from "./queries";

async function logProjectActivity(
  supabase: SupabaseClient,
  workspaceId: string,
  projectId: string,
  entityType: "project" | "task" | "document",
  entityId: string,
  eventType: string,
  userId: string
) {
  await supabase.from("client_project_activity_logs").insert({
    workspace_id: workspaceId,
    project_id: projectId,
    entity_type: entityType,
    entity_id: entityId,
    event_type: eventType,
    user_id: userId,
  });
}

function revalidatePortal(projectId: string) {
  revalidatePath(`/projets-clients/projets/${projectId}`);
}

/**
 * Vérifie qu'un projet client appartient bien au workspace de l'acteur —
 * sans ce contrôle, un membre du workspace A ayant la permission `portal.*`
 * (valide sur A) peut agir sur le portail d'un projet du workspace B en
 * fournissant simplement son UUID (faille corrigée — audit sécurité). À
 * appeler avant toute création qui ne peut pas être bornée par un simple
 * `.eq("workspace_id", ...)` sur une mise à jour (insert, ou lecture agrégée
 * comme la prévisualisation).
 */
async function assertProjectInWorkspace(supabase: SupabaseClient, projectId: string, workspaceId: string): Promise<boolean> {
  const { data } = await supabase.from("client_projects").select("id").eq("id", projectId).eq("workspace_id", workspaceId).maybeSingle();
  return Boolean(data);
}

export async function setPortalStatus(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const status = String(formData.get("status") ?? "") as PortalStatus;
  if (!projectId || !status) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.activate");
  if (denied) return { error: denied };
  if (!(await assertProjectInWorkspace(supabase, projectId, workspace.id))) return { error: "Projet introuvable." };

  const { data: existing } = await supabase.from("client_project_portals").select("id").eq("project_id", projectId).eq("workspace_id", workspace.id).maybeSingle();
  const { error } = existing
    ? await supabase.from("client_project_portals").update({ status }).eq("id", existing.id).eq("workspace_id", workspace.id)
    : await supabase.from("client_project_portals").insert({ workspace_id: workspace.id, project_id: projectId, status });
  if (error) return { error: error.message };

  await logProjectActivity(supabase, workspace.id, projectId, "project", projectId, "portal_status_changed", user.id);
  revalidatePortal(projectId);
  return { success: true };
}

export async function updatePortalAppearance(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  if (!projectId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.configure");
  if (denied) return { error: denied };
  if (!(await assertProjectInWorkspace(supabase, projectId, workspace.id))) return { error: "Projet introuvable." };

  const values = {
    workspace_id: workspace.id,
    project_id: projectId,
    title: String(formData.get("title") ?? "").trim() || null,
    welcome_message: String(formData.get("welcomeMessage") ?? "").trim() || null,
    tone: (String(formData.get("tone") ?? "professional") as PortalTone) || "professional",
    accent_color: String(formData.get("accentColor") ?? "").trim() || null,
    cover_image_url: String(formData.get("coverImageUrl") ?? "").trim() || null,
  };

  const { data: existing } = await supabase.from("client_project_portals").select("id").eq("project_id", projectId).eq("workspace_id", workspace.id).maybeSingle();
  const { error } = existing
    ? await supabase.from("client_project_portals").update(values).eq("id", existing.id).eq("workspace_id", workspace.id)
    : await supabase.from("client_project_portals").insert(values);
  if (error) return { error: error.message };

  revalidatePortal(projectId);
  return { success: true };
}

export async function publishPortalChanges(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  if (!projectId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.publish");
  if (denied) return { error: denied };
  if (!(await assertProjectInWorkspace(supabase, projectId, workspace.id))) return { error: "Projet introuvable." };

  await supabase
    .from("client_project_tasks")
    .update({ publication_status: "published" })
    .eq("project_id", projectId)
    .eq("workspace_id", workspace.id)
    .eq("client_visibility", "client")
    .eq("publication_status", "draft");
  await supabase
    .from("client_project_milestones")
    .update({ publication_status: "published" })
    .eq("project_id", projectId)
    .eq("workspace_id", workspace.id)
    .eq("client_visibility", "client")
    .eq("publication_status", "draft");
  await supabase
    .from("client_project_documents")
    .update({ publication_status: "published" })
    .eq("project_id", projectId)
    .eq("workspace_id", workspace.id)
    .eq("client_visibility", "client")
    .eq("publication_status", "draft");
  await supabase
    .from("client_project_timeline_events")
    .update({ publication_status: "published", published_at: new Date().toISOString() })
    .eq("project_id", projectId)
    .eq("workspace_id", workspace.id)
    .eq("publication_status", "draft");

  const { data: existing } = await supabase.from("client_project_portals").select("id").eq("project_id", projectId).eq("workspace_id", workspace.id).maybeSingle();
  const values = { last_published_at: new Date().toISOString(), published_by_user_id: user.id };
  if (existing) await supabase.from("client_project_portals").update(values).eq("id", existing.id).eq("workspace_id", workspace.id);
  else await supabase.from("client_project_portals").insert({ workspace_id: workspace.id, project_id: projectId, ...values });

  await logProjectActivity(supabase, workspace.id, projectId, "project", projectId, "portal_published", user.id);
  revalidatePortal(projectId);
  return { success: true };
}

export async function setTaskClientVisibility(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const clientVisibility = String(formData.get("clientVisibility") ?? "internal");
  if (!taskId || !projectId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.configure");
  if (denied) return { error: denied };

  const values: Record<string, unknown> = { client_visibility: clientVisibility };
  if (formData.has("clientTitle")) values.client_title = String(formData.get("clientTitle") ?? "").trim() || null;
  if (formData.has("clientDescription")) values.client_description = String(formData.get("clientDescription") ?? "").trim() || null;
  if (formData.has("clientStatusLabel")) values.client_status_label = String(formData.get("clientStatusLabel") ?? "").trim() || null;
  if (formData.has("clientActionNeeded")) values.client_action_needed = String(formData.get("clientActionNeeded") ?? "").trim() || null;
  if (clientVisibility === "internal") values.publication_status = "draft";

  const { error } = await supabase.from("client_project_tasks").update(values).eq("id", taskId).eq("project_id", projectId).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  if (clientVisibility === "client") {
    await logProjectActivity(supabase, workspace.id, projectId, "task", taskId, "task_shared_with_client", user.id);
  }
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: clientVisibility === "client" ? "client_project.task.published" : "client_project.task.unpublished",
    module: "client_project",
    entityType: "task",
    entityId: taskId,
    source: "web",
  });
  revalidatePortal(projectId);
  return { success: true };
}

export async function setMilestoneClientVisibility(formData: FormData) {
  const milestoneId = String(formData.get("milestoneId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const clientVisibility = String(formData.get("clientVisibility") ?? "internal");
  if (!milestoneId || !projectId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.configure");
  if (denied) return { error: denied };

  const values: Record<string, unknown> = { client_visibility: clientVisibility };
  if (formData.has("clientTitle")) values.client_title = String(formData.get("clientTitle") ?? "").trim() || null;
  if (formData.has("clientDescription")) values.client_description = String(formData.get("clientDescription") ?? "").trim() || null;
  if (clientVisibility === "internal") values.publication_status = "draft";

  const { error } = await supabase.from("client_project_milestones").update(values).eq("id", milestoneId).eq("project_id", projectId).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: clientVisibility === "client" ? "client_project.milestone.published" : "client_project.milestone.unpublished",
    module: "client_project",
    entityType: "milestone",
    entityId: milestoneId,
    source: "web",
  });
  revalidatePortal(projectId);
  return { success: true };
}

export async function setDocumentClientVisibility(formData: FormData) {
  const documentId = String(formData.get("documentId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const clientVisibility = String(formData.get("clientVisibility") ?? "internal");
  if (!documentId || !projectId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.document.share");
  if (denied) return { error: denied };

  const values: Record<string, unknown> = { client_visibility: clientVisibility };
  if (clientVisibility === "internal") values.publication_status = "draft";

  const { error } = await supabase.from("client_project_documents").update(values).eq("id", documentId).eq("project_id", projectId).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  if (clientVisibility === "client") {
    await logProjectActivity(supabase, workspace.id, projectId, "document", documentId, "document_shared_with_client", user.id);
  }
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: clientVisibility === "client" ? "client_project.document.published" : "client_project.document.unpublished",
    module: "client_project",
    entityType: "document",
    entityId: documentId,
    source: "web",
  });
  revalidatePortal(projectId);
  return { success: true };
}

export async function createTimelineEvent(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const internalTitle = String(formData.get("internalTitle") ?? "").trim();
  const eventDate = String(formData.get("eventDate") ?? "");
  if (!projectId || !internalTitle || !eventDate) return { error: "Titre interne et date sont requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.configure");
  if (denied) return { error: denied };
  if (!(await assertProjectInWorkspace(supabase, projectId, workspace.id))) return { error: "Projet introuvable." };

  const { error } = await supabase.from("client_project_timeline_events").insert({
    workspace_id: workspace.id,
    project_id: projectId,
    event_type: String(formData.get("eventType") ?? "update"),
    internal_title: internalTitle,
    client_title: String(formData.get("clientTitle") ?? "").trim() || null,
    client_description: String(formData.get("clientDescription") ?? "").trim() || null,
    event_date: eventDate,
    status: String(formData.get("status") ?? "upcoming"),
    created_by_user_id: user.id,
  });
  if (error) return { error: error.message };

  revalidatePortal(projectId);
  return { success: true };
}

export async function publishTimelineEvent(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!eventId || !projectId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.publish");
  if (denied) return { error: denied };

  const { error } = await supabase
    .from("client_project_timeline_events")
    .update({ publication_status: "published", published_at: new Date().toISOString() })
    .eq("id", eventId)
    .eq("project_id", projectId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePortal(projectId);
  return { success: true };
}

export async function deleteTimelineEvent(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!eventId || !projectId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.configure");
  if (denied) return { error: denied };

  const { error } = await supabase.from("client_project_timeline_events").delete().eq("id", eventId).eq("project_id", projectId).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePortal(projectId);
  return { success: true };
}

export async function createApprovalRequest(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const entityType = String(formData.get("entityType") ?? "other");
  if (!projectId || !title) return { error: "Titre requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.approval.request");
  if (denied) return { error: denied };
  if (!(await assertProjectInWorkspace(supabase, projectId, workspace.id))) return { error: "Projet introuvable." };

  const { data: approval, error } = await supabase
    .from("client_project_approvals")
    .insert({
      workspace_id: workspace.id,
      project_id: projectId,
      entity_type: entityType,
      title,
      description: String(formData.get("description") ?? "").trim() || null,
      requested_by_user_id: user.id,
      due_date: String(formData.get("dueDate") ?? "") || null,
      status: "sent",
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.approval.requested",
    module: "client_project",
    entityType: "approval",
    entityId: approval.id,
    entityLabel: title,
    source: "web",
  });
  revalidatePortal(projectId);
  return { success: true };
}

/**
 * Invite un contact client. Si un compte portail existe déjà pour cet
 * e-mail (déjà invité sur un autre projet de l'entreprise), on le rattache
 * directement. Sinon, on crée une invitation par jeton — le lien doit être
 * transmis manuellement par l'équipe (pas d'envoi d'e-mail automatique dans
 * cette app, cf. limitation déjà rencontrée pour les membres internes).
 */
export async function invitePortalContact(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = String(formData.get("role") ?? "contributor") as PortalMemberRole;
  if (!projectId || !email) return { error: "E-mail requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.invite");
  if (denied) return { error: denied };
  if (!(await assertProjectInWorkspace(supabase, projectId, workspace.id))) return { error: "Projet introuvable." };

  const { data: existingMember } = await supabase
    .from("client_project_portal_members")
    .select("id, status")
    .eq("project_id", projectId)
    .eq("invited_email", email)
    .maybeSingle();
  if (existingMember && existingMember.status !== "removed") {
    return { error: "Ce contact a déjà été invité sur ce projet." };
  }

  const { data: existingPortalUser } = await supabase.from("portal_users").select("id").eq("email", email).maybeSingle();

  const base = {
    workspace_id: workspace.id,
    project_id: projectId,
    invited_email: email,
    role,
    invited_by_user_id: user.id,
  };

  if (existingPortalUser) {
    const { error } = await supabase.from("client_project_portal_members").insert({
      ...base,
      portal_user_id: existingPortalUser.id,
      status: "active",
      accepted_at: new Date().toISOString(),
    });
    if (error) return { error: error.message };
  } else {
    const token = randomBytes(24).toString("hex");
    const expires = new Date();
    expires.setDate(expires.getDate() + 14);
    const { error } = await supabase.from("client_project_portal_members").insert({
      ...base,
      status: "invited",
      invite_token: token,
      invite_expires_at: expires.toISOString(),
    });
    if (error) return { error: error.message };
  }

  await logProjectActivity(supabase, workspace.id, projectId, "project", projectId, "portal_contact_invited", user.id);
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.portal.contact_invited",
    module: "client_project",
    entityType: "project",
    entityId: projectId,
    metadata: { invitedEmail: email, role },
    source: "web",
  });
  revalidatePortal(projectId);
  return { success: true };
}

export async function changePortalContactRole(formData: FormData) {
  const memberId = String(formData.get("memberId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const role = String(formData.get("role") ?? "") as PortalMemberRole;
  if (!memberId || !role) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.invite");
  if (denied) return { error: denied };

  const { error } = await supabase.from("client_project_portal_members").update({ role }).eq("id", memberId).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePortal(projectId);
  return { success: true };
}

async function setPortalMemberStatus(memberId: string, projectId: string, status: "active" | "suspended" | "removed") {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.suspend_access");
  if (denied) return { error: denied };

  const { error } = await supabase.from("client_project_portal_members").update({ status }).eq("id", memberId).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePortal(projectId);
  return { success: true };
}

export async function suspendPortalContact(formData: FormData) {
  const memberId = String(formData.get("memberId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!memberId) return { error: "Requête invalide." };
  return setPortalMemberStatus(memberId, projectId, "suspended");
}

export async function reactivatePortalContact(formData: FormData) {
  const memberId = String(formData.get("memberId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!memberId) return { error: "Requête invalide." };
  return setPortalMemberStatus(memberId, projectId, "active");
}

export async function removePortalContact(formData: FormData) {
  const memberId = String(formData.get("memberId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!memberId) return { error: "Requête invalide." };
  return setPortalMemberStatus(memberId, projectId, "removed");
}

/**
 * Alimente l'onglet Prévisualisation : réutilise exactement les mêmes
 * requêtes que le vrai portail (filtrées par visibilité/publication), pas
 * une maquette séparée — cf. section 28 du prompt ("la prévisualisation
 * doit utiliser les vraies règles de permissions").
 */
export async function getPortalPreviewData(projectId: string) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "portal.configure");
  if (denied) return { error: denied };
  if (!(await assertProjectInWorkspace(supabase, projectId, workspace.id))) return { error: "Projet introuvable." };

  const [overview, timeline, milestones, tasks, documents, approvals] = await Promise.all([
    getPortalProjectOverview(supabase, projectId),
    getPortalTimeline(supabase, projectId),
    getPortalMilestones(supabase, projectId),
    getPortalTasks(supabase, projectId),
    getPortalDocuments(supabase, projectId),
    getApprovals(supabase, projectId),
  ]);

  return { overview, timeline, milestones, tasks, documents, approvals: approvals.filter((a) => a.status !== "draft") };
}
