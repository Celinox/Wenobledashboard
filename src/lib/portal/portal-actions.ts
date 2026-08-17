"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePortalProjectAccess } from "./session";
import { getPortalTaskComments } from "./portal-queries";

export async function acceptPortalInvite(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!token || !firstName || !password || password.length < 8) {
    return { error: "Prénom et mot de passe (8 caractères minimum) sont requis." };
  }

  const supabase = await createClient();
  const { data: membership } = await supabase
    .from("client_project_portal_members")
    .select("id, invited_email, invite_expires_at, status, portal_user_id")
    .eq("invite_token", token)
    .maybeSingle();

  if (!membership || membership.status !== "invited") return { error: "Invitation invalide ou déjà utilisée." };
  if (membership.invite_expires_at && new Date(membership.invite_expires_at).getTime() < Date.now()) {
    return { error: "Cette invitation a expiré. Demande un nouveau lien à ton contact Wenoble." };
  }

  const { data: signUpResult, error: signUpError } = await supabase.auth.signUp({
    email: membership.invited_email,
    password,
  });
  if (signUpError || !signUpResult.user) {
    return { error: signUpError?.message ?? "Impossible de créer le compte." };
  }

  const { error: portalUserError } = await supabase.from("portal_users").upsert({
    id: signUpResult.user.id,
    email: membership.invited_email,
    first_name: firstName,
    last_name: lastName || null,
    status: "active",
    last_login_at: new Date().toISOString(),
  });
  if (portalUserError) return { error: portalUserError.message };

  const { error: membershipError } = await supabase
    .from("client_project_portal_members")
    .update({
      portal_user_id: signUpResult.user.id,
      status: "active",
      accepted_at: new Date().toISOString(),
      invite_token: null,
    })
    .eq("id", membership.id);
  if (membershipError) {
    return {
      error:
        "Ton compte a été créé mais l'invitation n'a pas pu être finalisée. Contacte ton interlocuteur Wenoble.",
    };
  }

  redirect("/portal");
}

export async function portalLogin(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "E-mail et mot de passe requis." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: "E-mail ou mot de passe incorrect." };

  const { data: portalUser } = await supabase.from("portal_users").select("id, status").eq("id", data.user.id).maybeSingle();
  if (!portalUser) {
    await supabase.auth.signOut();
    return { error: "Ce compte n'est pas un compte du portail client." };
  }
  if (portalUser.status === "suspended") {
    await supabase.auth.signOut();
    return { error: "Cet accès a été suspendu. Contacte ton interlocuteur Wenoble." };
  }

  await supabase.from("portal_users").update({ last_login_at: new Date().toISOString() }).eq("id", portalUser.id);
  redirect("/portal");
}

export async function portalLogout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/portal/login");
}

export async function postPortalComment(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const content = String(formData.get("content") ?? "").trim();
  if (!taskId || !projectId || !content) return { error: "Message vide." };

  const { supabase, portalUser, membership } = await requirePortalProjectAccess(projectId);
  if (membership.role === "observer") return { error: "Ton rôle ne permet pas de commenter." };

  const { error } = await supabase.from("client_project_task_comments").insert({
    workspace_id: membership.workspace_id,
    project_id: projectId,
    task_id: taskId,
    portal_user_id: portalUser.id,
    content,
    visibility: "client",
    author_type: "portal_user",
  });
  if (error) return { error: error.message };

  revalidatePath(`/portal/projects/${projectId}`);
  return { success: true };
}

export async function respondToApproval(formData: FormData) {
  const approvalId = String(formData.get("approvalId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const comment = String(formData.get("comment") ?? "").trim() || null;
  if (!approvalId || !projectId || (decision !== "approved" && decision !== "changes_requested")) {
    return { error: "Requête invalide." };
  }

  const { supabase, portalUser, membership } = await requirePortalProjectAccess(projectId);
  if (membership.role === "observer" || membership.role === "contributor") {
    return { error: "Ton rôle ne permet pas de répondre à une demande de validation." };
  }

  const { error: responseError } = await supabase.from("client_project_approval_responses").insert({
    workspace_id: membership.workspace_id,
    project_id: projectId,
    approval_id: approvalId,
    portal_user_id: portalUser.id,
    decision,
    comment,
  });
  if (responseError) return { error: responseError.message };

  const { error: statusError } = await supabase
    .from("client_project_approvals")
    .update({ status: decision === "approved" ? "approved" : "changes_requested" })
    .eq("id", approvalId)
    .eq("project_id", projectId);
  if (statusError) return { error: statusError.message };

  revalidatePath(`/portal/projects/${projectId}`);
  return { success: true };
}

export async function getTaskCommentsForPortal(projectId: string, taskId: string) {
  const { supabase } = await requirePortalProjectAccess(projectId);
  const { data: task } = await supabase.from("client_project_tasks").select("id").eq("id", taskId).eq("project_id", projectId).maybeSingle();
  if (!task) return [];
  return getPortalTaskComments(supabase, taskId);
}
