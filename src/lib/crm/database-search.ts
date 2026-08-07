"use server";

import { requireActiveWorkspace } from "@/lib/workspace/session";

export type DatabaseDealResult = {
  id: string;
  name: string;
  status: string;
  current_phase: "crm" | "sales" | "closed";
};

export type DatabasePersonResult = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  deals: DatabaseDealResult[];
};

export type DatabaseCompanyResult = {
  id: string;
  name: string;
  prospectCount: number;
};

// Vue de recherche unifiée au-dessus des données CRM existantes (prospects,
// deals, companies) — pas une copie : aucune nouvelle table, juste des
// requêtes croisées scopées au workspace, exactement comme searchProspects
// dans prospects/actions.ts. Limité à 20 personnes / 8 entreprises pour
// rester rapide même avec un gros import.
export async function searchCommercialDatabase(query: string): Promise<
  { error: string } | { success: true; persons: DatabasePersonResult[]; companies: DatabaseCompanyResult[] }
> {
  const trimmed = query.trim();
  if (!trimmed) return { success: true, persons: [], companies: [] };

  const { supabase, workspace } = await requireActiveWorkspace();

  const { data: prospects, error: prospectError } = await supabase
    .from("prospects")
    .select("id, first_name, last_name, email, phone, company")
    .eq("workspace_id", workspace.id)
    .or(
      `first_name.ilike.%${trimmed}%,last_name.ilike.%${trimmed}%,email.ilike.%${trimmed}%,phone.ilike.%${trimmed}%,company.ilike.%${trimmed}%`
    )
    .limit(20);
  if (prospectError) return { error: prospectError.message };

  const prospectIds = (prospects ?? []).map((p) => p.id as string);
  const { data: deals } =
    prospectIds.length > 0
      ? await supabase
          .from("deals")
          .select("id, name, status, current_phase, prospect_id")
          .in("prospect_id", prospectIds)
      : { data: [] as unknown[] };

  const dealsByProspect: Record<string, DatabaseDealResult[]> = {};
  for (const row of (deals ?? []) as Array<{ id: string; name: string; status: string; current_phase: string; prospect_id: string }>) {
    const list = dealsByProspect[row.prospect_id] ?? (dealsByProspect[row.prospect_id] = []);
    list.push({
      id: row.id,
      name: row.name,
      status: row.status,
      current_phase: (row.current_phase as "crm" | "sales" | "closed") ?? "crm",
    });
  }

  const persons: DatabasePersonResult[] = (prospects ?? []).map((p) => ({
    id: p.id as string,
    firstName: p.first_name as string,
    lastName: p.last_name as string,
    email: p.email as string | null,
    phone: p.phone as string | null,
    company: p.company as string | null,
    deals: dealsByProspect[p.id as string] ?? [],
  }));

  // La table companies (migration 0031) peut ne pas encore exister —
  // dégrade silencieusement vers une liste vide plutôt que de faire
  // échouer toute la recherche.
  let companies: DatabaseCompanyResult[] = [];
  try {
    const { data: companyRows, error: companyError } = await supabase
      .from("companies")
      .select("id, name")
      .eq("workspace_id", workspace.id)
      .ilike("name", `%${trimmed}%`)
      .limit(8);
    if (!companyError && companyRows) {
      const companyIds = companyRows.map((c) => c.id as string);
      const { data: prospectCounts } =
        companyIds.length > 0
          ? await supabase.from("prospects").select("company_id").in("company_id", companyIds)
          : { data: [] as unknown[] };
      const countByCompany: Record<string, number> = {};
      for (const row of (prospectCounts ?? []) as Array<{ company_id: string }>) {
        countByCompany[row.company_id] = (countByCompany[row.company_id] ?? 0) + 1;
      }
      companies = companyRows.map((c) => ({
        id: c.id as string,
        name: c.name as string,
        prospectCount: countByCompany[c.id as string] ?? 0,
      }));
    }
  } catch {
    companies = [];
  }

  return { success: true, persons, companies };
}
