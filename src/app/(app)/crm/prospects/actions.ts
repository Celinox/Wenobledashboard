"use server";

import { revalidatePath } from "next/cache";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { requirePermission } from "@/lib/permissions/service";
import { logActivity } from "@/lib/crm/activity";
import { findOrCreateCompany } from "@/lib/crm/companies";

const EXTENDED_PROSPECT_FIELDS = ["status", "source", "location"] as const;

function stripExtendedProspectFields<T extends Record<string, unknown>>(fields: T) {
  const copy = { ...fields };
  for (const key of EXTENDED_PROSPECT_FIELDS) delete (copy as Record<string, unknown>)[key];
  return copy;
}

function prospectFieldsFromForm(formData: FormData) {
  return {
    first_name: String(formData.get("firstName") ?? "").trim(),
    last_name: String(formData.get("lastName") ?? "").trim(),
    company: String(formData.get("company") ?? "").trim() || null,
    email: String(formData.get("email") ?? "").trim() || null,
    phone: String(formData.get("phone") ?? "").trim() || null,
    job_title: String(formData.get("jobTitle") ?? "").trim() || null,
    owner_id: String(formData.get("ownerId") ?? "") || null,
    status: String(formData.get("status") ?? "active"),
    source: String(formData.get("source") ?? "").trim() || null,
    location: String(formData.get("location") ?? "").trim() || null,
    note: String(formData.get("note") ?? "").trim() || null,
  };
}

// Recherche serveur pour le ProspectPicker (fiche affaire) — remplace le
// chargement de la totalité des prospects du workspace (5597 lignes vues en
// production) sur CHAQUE affichage du Kanban, alors qu'il ne sert qu'à cette
// recherche ponctuelle. Plafonné à 20 résultats, jamais utilisé pour lister.
export async function searchProspects(query: string) {
  const { supabase, workspace } = await requireActiveWorkspace();
  const trimmed = query.trim();
  if (!trimmed) return { success: true, prospects: [] };

  const { data, error } = await supabase
    .from("prospects")
    .select("id, first_name, last_name, company")
    .eq("workspace_id", workspace.id)
    .or(`first_name.ilike.%${trimmed}%,last_name.ilike.%${trimmed}%,company.ilike.%${trimmed}%`)
    .order("first_name", { ascending: true })
    .limit(20);

  if (error) return { error: error.message };
  return { success: true, prospects: data ?? [] };
}

export async function createProspect(formData: FormData) {
  const fields = prospectFieldsFromForm(formData);
  if (!fields.first_name || !fields.last_name || !fields.owner_id) {
    return { error: "Prénom, nom et responsable sont requis." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  // Rattache automatiquement (ou crée) l'entreprise correspondant au texte
  // libre saisi — une seule donnée commerciale plutôt que company.text isolé
  // (audit CRM §1/§7). `null` si le texte est vide ou si la migration 0031
  // n'est pas encore appliquée : ne doit jamais bloquer la création.
  const companyId = fields.company ? await findOrCreateCompany(supabase, workspace.id, fields.company) : null;

  let { data, error } = await supabase
    .from("prospects")
    .insert({ ...fields, company_id: companyId, workspace_id: workspace.id })
    .select("id")
    .single();

  if (error?.code === "42703") {
    ({ data, error } = await supabase
      .from("prospects")
      .insert({ ...stripExtendedProspectFields(fields), workspace_id: workspace.id })
      .select("id")
      .single());
  }
  if (error || !data) return { error: error?.message ?? "Erreur inconnue." };

  await logActivity(supabase, {
    entityType: "prospect",
    entityId: data.id,
    actorId: user.id,
    type: "prospect_created",
    payload: { name: `${fields.first_name} ${fields.last_name}` },
  });

  revalidatePath("/crm/prospects");
  revalidatePath("/crm/affaires");
  return { success: true, prospectId: data.id as string };
}

export async function updateProspect(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const fields = prospectFieldsFromForm(formData);
  if (!id || !fields.first_name || !fields.last_name || !fields.owner_id) {
    return { error: "Prénom, nom et responsable sont requis." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: before } = await supabase
    .from("prospects")
    .select("owner_id")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .single();

  const companyId = fields.company ? await findOrCreateCompany(supabase, workspace.id, fields.company) : null;

  const { error } = await supabase
    .from("prospects")
    .update({ ...fields, company_id: companyId })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error?.code === "42703") {
    // Ne JAMAIS réessayer en silence en retirant statut/source/localisation
    // puis rapporter un succès : l'utilisateur croirait ces champs
    // enregistrés alors qu'ils viennent d'être perdus. On échoue clairement.
    return {
      error:
        "Certains champs (statut, source ou localisation) n'ont pas pu être enregistrés : la base de données n'est pas à jour. Contacte un administrateur.",
    };
  }
  if (error) return { error: error.message };

  if (before && before.owner_id !== fields.owner_id) {
    await logActivity(supabase, {
      entityType: "prospect",
      entityId: id,
      actorId: user.id,
      type: "owner_changed",
      payload: {},
    });
  }

  revalidatePath("/crm/prospects");
  revalidatePath("/crm/affaires");
  return { success: true };
}

export type ImportProspectRow = {
  firstName: string;
  lastName: string;
  company?: string;
  email?: string;
  phone?: string;
  jobTitle?: string;
  status?: string;
  source?: string;
  location?: string;
  note?: string;
};

export async function importProspects(rows: ImportProspectRow[]) {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const validRows = rows.filter((r) => r.firstName?.trim() && r.lastName?.trim());
  if (validRows.length === 0) {
    return { error: "Aucune ligne valide (prénom et nom requis)." };
  }

  const payload = validRows.map((r) => ({
    first_name: r.firstName.trim(),
    last_name: r.lastName.trim(),
    company: r.company?.trim() || null,
    email: r.email?.trim() || null,
    phone: r.phone?.trim() || null,
    job_title: r.jobTitle?.trim() || null,
    owner_id: user.id,
    status: r.status?.trim() || "active",
    source: r.source?.trim() || null,
    location: r.location?.trim() || null,
    note: r.note?.trim() || null,
    workspace_id: workspace.id,
  }));

  let { data, error } = await supabase.from("prospects").insert(payload).select("id");

  if (error?.code === "42703") {
    ({ data, error } = await supabase
      .from("prospects")
      .insert(payload.map(stripExtendedProspectFields))
      .select("id"));
  }

  if (error) return { error: error.message };

  revalidatePath("/crm/prospects");
  revalidatePath("/crm/affaires");
  return {
    success: true,
    imported: data?.length ?? 0,
    skipped: rows.length - validRows.length,
  };
}

export async function updateLastContacted(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Prospect invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("prospects")
    .update({ last_contacted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/crm/prospects");
  return { success: true };
}

export async function archiveProspect(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const archived = formData.get("archived") !== "false";
  if (!id) return { error: "Prospect invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("prospects")
    .update({ is_archived: archived })
    .eq("id", id)
    .eq("workspace_id", workspace.id);

  if (error) {
    if (error.code === "42703") {
      return {
        error:
          "L'archivage nécessite la migration de base de données 0006, pas encore appliquée.",
      };
    }
    return { error: error.message };
  }

  revalidatePath("/crm/prospects");
  return { success: true };
}

export async function deleteProspect(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Prospect invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("prospects")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspace.id);

  if (error) {
    if (error.code === "23503") {
      return {
        error:
          "Impossible de supprimer ce prospect : des affaires y sont encore associées.",
      };
    }
    return { error: error.message };
  }

  revalidatePath("/crm/prospects");
  return { success: true };
}

// ---------- Actions groupées (§29) — sélection multiple sur la liste ----------

export async function bulkUpdateProspectsOwner(ids: string[], ownerId: string) {
  if (ids.length === 0 || !ownerId) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "prospect.update");
  if (denied) return { error: denied };

  const { error } = await supabase
    .from("prospects")
    .update({ owner_id: ownerId })
    .in("id", ids)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/crm/prospects");
  return { success: true, updated: ids.length };
}

export async function bulkArchiveProspects(ids: string[], archived: boolean) {
  if (ids.length === 0) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "prospect.update");
  if (denied) return { error: denied };

  const { error } = await supabase
    .from("prospects")
    .update({ is_archived: archived })
    .in("id", ids)
    .eq("workspace_id", workspace.id);
  if (error) {
    if (error.code === "42703") {
      return { error: "L'archivage nécessite la migration de base de données 0006, pas encore appliquée." };
    }
    return { error: error.message };
  }

  revalidatePath("/crm/prospects");
  return { success: true, updated: ids.length };
}

// Une suppression groupée peut échouer partiellement (prospects avec
// affaires liées, FK ON DELETE RESTRICT) — on supprime un par un pour
// pouvoir rapporter précisément ce qui a été fait plutôt que de tout
// annuler sur le premier échec.
export async function bulkDeleteProspects(ids: string[]) {
  if (ids.length === 0) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "prospect.delete");
  if (denied) return { error: denied };

  let deleted = 0;
  let skipped = 0;
  for (const id of ids) {
    const { error } = await supabase
      .from("prospects")
      .delete()
      .eq("id", id)
      .eq("workspace_id", workspace.id);
    if (error) skipped++;
    else deleted++;
  }

  revalidatePath("/crm/prospects");
  return { success: true, deleted, skipped };
}
