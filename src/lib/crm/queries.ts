import type { SupabaseClient } from "@supabase/supabase-js";
import type { LossReason, DealPhaseFields } from "@/lib/crm/types";

// Supabase/PostgREST plafonne chaque requête à 1000 lignes par défaut : au
// delà (ex. 5597 prospects, 1293+ affaires après l'import Pipedrive), une
// simple `.select()` tronque silencieusement le résultat sans erreur. Ce
// helper boucle sur `.range()` par pages de 1000 jusqu'à épuisement pour les
// listes CRM désormais assez grandes pour dépasser cette limite.
const SUPABASE_PAGE_SIZE = 1000;

async function fetchAllRows<T = unknown>(
  build: (from: number, to: number) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await build(from, from + SUPABASE_PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < SUPABASE_PAGE_SIZE) break;
    from += SUPABASE_PAGE_SIZE;
  }
  return rows;
}

export type PipelineWithStages = {
  id: string;
  name: string;
  position: number;
  is_locked: boolean;
  pipeline_stages: {
    id: string;
    pipeline_id: string;
    name: string;
    position: number;
    is_locked: boolean;
    default_probability: number | null;
    stage_type: "normal" | "sales_entry" | "lost";
  }[];
};

export async function getPipelinesWithStages(supabase: SupabaseClient, workspaceId: string) {
  const { data, error } = await supabase
    .from("pipelines")
    .select(
      "id, name, position, is_locked, pipeline_stages(id, pipeline_id, name, position, is_locked, default_probability, stage_type)"
    )
    .eq("workspace_id", workspaceId)
    .order("position", { ascending: true })
    .order("position", { ascending: true, referencedTable: "pipeline_stages" });

  if (!error) {
    return (data ?? []) as PipelineWithStages[];
  }

  if (error.code !== "42703") throw error;

  const fallback = await supabase
    .from("pipelines")
    .select("id, name, position, pipeline_stages(id, pipeline_id, name, position)")
    .eq("workspace_id", workspaceId)
    .order("position", { ascending: true })
    .order("position", { ascending: true, referencedTable: "pipeline_stages" });

  if (fallback.error) throw fallback.error;
  return ((fallback.data ?? []) as unknown[]).map((row) => {
    const p = row as Record<string, unknown>;
    return {
      ...p,
      is_locked: false,
      pipeline_stages: (p.pipeline_stages as Record<string, unknown>[]).map((s) => ({
        ...s,
        is_locked: false,
        default_probability: null,
        stage_type: "normal",
      })),
    };
  }) as PipelineWithStages[];
}

// Colonnes de base (0001) < étendues CRM (0003) < revenu/archivage (0005/0006).
// Tant qu'une migration n'est pas appliquée, on retombe sur le palier précédent
// avec des valeurs par défaut pour ne pas casser le CRM existant.
const BASE_DEAL_COLUMNS =
  "id, name, stage_id, position, amount, estimated_close_date, status, note, created_at, prospect:prospects!deals_prospect_id_fkey(id, first_name, last_name, company, phone, email), owner:profiles!deals_owner_id_fkey(id, full_name, email)";
const CRM_DEAL_COLUMNS =
  "id, name, stage_id, position, amount, currency, probability, priority, source, estimated_close_date, status, note, created_at, prospect:prospects!deals_prospect_id_fkey(id, first_name, last_name, company, phone, email), owner:profiles!deals_owner_id_fkey(id, full_name, email)";
const EXTENDED_DEAL_COLUMNS =
  "id, name, stage_id, position, amount, currency, probability, priority, source, estimated_close_date, status, note, created_at, won_at, lost_at, loss_reason, loss_comment, is_archived, revenue_type, recurring_amount, recurring_frequency, recurring_start_date, recurring_status, prospect:prospects!deals_prospect_id_fkey(id, first_name, last_name, company, phone, email), owner:profiles!deals_owner_id_fkey(id, full_name, email)";
const PHASE_DEAL_COLUMNS =
  "id, name, stage_id, position, amount, currency, probability, priority, source, estimated_close_date, status, note, created_at, won_at, lost_at, loss_reason, loss_comment, is_archived, revenue_type, recurring_amount, recurring_frequency, recurring_start_date, recurring_status, current_phase, crm_pipeline_id, crm_stage_id, crm_status, crm_closed_at, crm_closed_by_user_id, crm_loss_reason, crm_loss_comment, crm_competitor, crm_reopen_at, crm_last_stage_id, sales_pipeline_id, sales_stage_id, sales_status, sales_closed_at, sales_closed_by_user_id, sales_closure_comment, sales_last_stage_id, prospect:prospects!deals_prospect_id_fkey(id, first_name, last_name, company, phone, email), owner:profiles!deals_owner_id_fkey(id, full_name, email)";

export type DealWithRelations = DealPhaseFields & {
  id: string;
  name: string;
  stage_id: string;
  position: number;
  amount: number | null;
  currency: string;
  probability: number | null;
  priority: "low" | "normal" | "high" | "urgent";
  source: string | null;
  estimated_close_date: string | null;
  status: "open" | "won" | "lost";
  note: string | null;
  created_at: string;
  won_at: string | null;
  lost_at: string | null;
  loss_reason: LossReason | null;
  loss_comment: string | null;
  is_archived: boolean;
  revenue_type: "one_shot" | "recurring";
  recurring_amount: number | null;
  recurring_frequency: "monthly" | "annual" | null;
  recurring_start_date: string | null;
  recurring_status: "active" | "inactive" | null;
  prospect: { id: string; first_name: string; last_name: string; company: string | null; phone: string | null; email: string | null } | null;
  owner: { id: string; full_name: string | null; email: string | null } | null;
};

function withDealDefaults(row: Record<string, unknown>): DealWithRelations {
  return {
    currency: "EUR",
    probability: null,
    priority: "normal",
    source: null,
    won_at: null,
    lost_at: null,
    loss_reason: null,
    loss_comment: null,
    is_archived: false,
    revenue_type: "one_shot",
    recurring_amount: null,
    recurring_frequency: null,
    recurring_start_date: null,
    recurring_status: null,
    current_phase: "crm",
    crm_pipeline_id: null,
    crm_stage_id: null,
    crm_status: (row.status as "open" | "won" | "lost" | undefined) ?? "open",
    crm_closed_at: null,
    crm_closed_by_user_id: null,
    crm_loss_reason: null,
    crm_loss_comment: null,
    crm_competitor: null,
    crm_reopen_at: null,
    crm_last_stage_id: null,
    sales_pipeline_id: null,
    sales_stage_id: null,
    sales_status: "open",
    sales_closed_at: null,
    sales_closed_by_user_id: null,
    sales_closure_comment: null,
    sales_last_stage_id: null,
    ...row,
  } as DealWithRelations;
}

async function selectDeals(
  supabase: SupabaseClient,
  build: (columns: string) => PromiseLike<{ data: unknown; error: { code?: string } | null }>
) {
  const phase = await build(PHASE_DEAL_COLUMNS);
  if (!phase.error) return phase;
  if (phase.error.code !== "42703") return phase;

  const extended = await build(EXTENDED_DEAL_COLUMNS);
  if (!extended.error) return extended;
  if (extended.error.code !== "42703") return extended;

  const crm = await build(CRM_DEAL_COLUMNS);
  if (!crm.error) return crm;
  if (crm.error.code !== "42703") return crm;

  return build(BASE_DEAL_COLUMNS);
}

// `stageIds` provient toujours d'un pipeline déjà filtré par workspace en amont
// (getPipelinesWithStages) : pas besoin d'un second filtre ici, l'appartenance
// des stages est garantie par leur provenance.
export async function getDealsByStageIds(
  supabase: SupabaseClient,
  stageIds: string[]
) {
  if (stageIds.length === 0) return [] as DealWithRelations[];

  const data = await fetchAllRows<unknown>((from, to) =>
    selectDeals(supabase, (columns) =>
      supabase
        .from("deals")
        .select(columns)
        .in("stage_id", stageIds)
        // Beaucoup d'affaires importées partagent exactement la même `position`
        // (attribuée en bloc pendant l'import) : sans second critère de tri
        // strictement unique, `.range()` peut renvoyer une même ligne deux fois
        // et en sauter une autre entre deux pages (l'ordre des égalités n'est
        // pas garanti stable par Postgres d'un appel à l'autre).
        .order("position", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    )
  );
  return data.map((row) => withDealDefaults(row as Record<string, unknown>));
}

// Toutes les affaires, toutes pipelines confondues — utilisé pour les indicateurs
// transverses (accueil, statistiques) qui doivent rester cohérents entre eux.
export async function getAllDeals(supabase: SupabaseClient, workspaceId: string) {
  const data = await fetchAllRows<unknown>((from, to) =>
    selectDeals(supabase, (columns) =>
      supabase.from("deals").select(columns).eq("workspace_id", workspaceId).order("id", { ascending: true }).range(from, to)
    )
  );
  return data.map((row) => withDealDefaults(row as Record<string, unknown>));
}

export async function getDealById(supabase: SupabaseClient, id: string, workspaceId: string) {
  const { data, error } = await selectDeals(supabase, (columns) =>
    supabase.from("deals").select(columns).eq("id", id).eq("workspace_id", workspaceId).single()
  );

  if (error) throw error;
  return withDealDefaults(data as Record<string, unknown>);
}

export type ProfileRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
};

// `profiles` n'a pas de workspace_id (un utilisateur peut appartenir à
// plusieurs workspaces) : on restreint plutôt aux membres du workspace actif.
export async function getProfiles(supabase: SupabaseClient, workspaceId: string) {
  const { data, error } = await supabase
    .from("workspace_members")
    .select("profile:profiles!workspace_members_user_id_fkey(id, full_name, email, avatar_url)")
    .eq("workspace_id", workspaceId)
    .eq("status", "active");

  if (error) throw error;
  return ((data ?? []) as unknown as { profile: ProfileRow | ProfileRow[] | null }[])
    .map((row) => (Array.isArray(row.profile) ? row.profile[0] : row.profile))
    .filter((p): p is ProfileRow => Boolean(p))
    .sort((a, b) => (a.full_name ?? "").localeCompare(b.full_name ?? ""));
}

const BASE_PROSPECT_COLUMNS =
  "id, first_name, last_name, company, email, phone, job_title, note, created_at, owner_id, owner:profiles(id, full_name, email)";
const FULL_PROSPECT_COLUMNS =
  "id, first_name, last_name, company, email, phone, job_title, status, source, location, last_contacted_at, next_follow_up_at, note, created_at, owner_id, owner:profiles(id, full_name, email)";
const EXTENDED_PROSPECT_COLUMNS =
  "id, first_name, last_name, company, email, phone, job_title, status, source, location, last_contacted_at, next_follow_up_at, note, created_at, owner_id, is_archived, owner:profiles(id, full_name, email)";
// Colonnes ajoutées par la migration 0031 (companies + traçabilité de
// conversion) — tentées en premier, avec repli en cascade sur EXTENDED si la
// migration n'est pas encore appliquée en base.
const WITH_COMPANY_PROSPECT_COLUMNS = `${EXTENDED_PROSPECT_COLUMNS}, company_id, converted_at, converted_deal_id`;

export type ProspectRow = {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  status: "active" | "inactive" | "lost";
  source: string | null;
  location: string | null;
  last_contacted_at: string | null;
  next_follow_up_at: string | null;
  note: string | null;
  created_at: string;
  owner_id: string;
  is_archived: boolean;
  company_id: string | null;
  converted_at: string | null;
  converted_deal_id: string | null;
  owner: { id: string; full_name: string | null; email: string | null } | null;
};

function withProspectDefaults(row: Record<string, unknown>): ProspectRow {
  return {
    status: "active",
    source: null,
    location: null,
    last_contacted_at: null,
    next_follow_up_at: null,
    is_archived: false,
    company_id: null,
    converted_at: null,
    converted_deal_id: null,
    ...row,
  } as ProspectRow;
}

async function selectProspects(
  supabase: SupabaseClient,
  build: (columns: string) => PromiseLike<{ data: unknown; error: { code?: string } | null }>
) {
  const withCompany = await build(WITH_COMPANY_PROSPECT_COLUMNS);
  if (!withCompany.error) return withCompany;
  if (withCompany.error.code !== "42703") return withCompany;

  const extended = await build(EXTENDED_PROSPECT_COLUMNS);
  if (!extended.error) return extended;
  if (extended.error.code !== "42703") return extended;

  const full = await build(FULL_PROSPECT_COLUMNS);
  if (!full.error) return full;

  if (full.error.code === "42703") {
    const base = await build(BASE_PROSPECT_COLUMNS);
    return base;
  }
  return full;
}

export async function getProspects(supabase: SupabaseClient, workspaceId: string) {
  const data = await fetchAllRows<unknown>((from, to) =>
    selectProspects(supabase, (columns) =>
      supabase
        .from("prospects")
        .select(columns)
        .eq("workspace_id", workspaceId)
        // Beaucoup de prospects importés partagent le même `created_at` à la
        // seconde près : `id` en second critère garantit un ordre total unique
        // pour que la pagination par `.range()` ne duplique/saute jamais une
        // ligne (Postgres ne garantit pas d'ordre stable entre égalités).
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to)
    )
  );
  return data.map((row) => withProspectDefaults(row as Record<string, unknown>));
}

export async function getProspectById(supabase: SupabaseClient, id: string, workspaceId: string) {
  const { data, error } = await selectProspects(supabase, (columns) =>
    supabase.from("prospects").select(columns).eq("id", id).eq("workspace_id", workspaceId).single()
  );

  if (error) throw error;
  return withProspectDefaults(data as Record<string, unknown>);
}

export async function getDealsSummary(supabase: SupabaseClient, workspaceId: string) {
  const probe = await supabase
    .from("deals")
    .select("id, name, prospect_id, status, current_phase")
    .eq("workspace_id", workspaceId)
    .limit(1);

  const hasPhaseColumn = probe.error?.code !== "42703";
  const columns = hasPhaseColumn
    ? "id, name, prospect_id, status, current_phase"
    : "id, name, prospect_id, status";

  const data = await fetchAllRows<{
    id: string;
    name: string;
    prospect_id: string;
    status: string;
    current_phase?: "crm" | "sales" | "closed";
  }>((from, to) =>
    supabase.from("deals").select(columns).eq("workspace_id", workspaceId).order("id", { ascending: true }).range(from, to)
  );
  return data.map((d) => ({ ...d, current_phase: d.current_phase ?? ("crm" as const) }));
}

export async function getCurrentProfileId(supabase: SupabaseClient) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

// ---------- Activité / notes / commentaires ----------
// Ces tables n'existent qu'après la migration 0003 ; les appelants doivent
// s'attendre à une exception tant qu'elle n'a pas été appliquée.
// Toutes sont accédées par (entity_type, entity_id) où l'entité (deal/prospect)
// appartient déjà, par construction, au workspace actif : le entity_id vient
// toujours d'une fiche déjà chargée via getDealById/getProspectById, elles-mêmes
// filtrées par workspace. On ne rajoute donc pas de filtre workspace_id ici en
// plus (la colonne existe mais servirait uniquement de redondance défensive).

export async function getActivities(
  supabase: SupabaseClient,
  entityType: "deal" | "prospect",
  entityId: string
) {
  const { data, error } = await supabase
    .from("activities")
    .select("id, entity_type, entity_id, type, payload, created_at, actor:profiles(id, full_name, email)")
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as import("./types").Activity[];
}

export async function getNotes(
  supabase: SupabaseClient,
  entityType: "deal" | "prospect",
  entityId: string
) {
  const { data, error } = await supabase
    .from("notes")
    .select("id, entity_type, entity_id, content, pinned, created_at, updated_at, author:profiles(id, full_name, email)")
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("pinned", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as import("./types").Note[];
}

export async function getComments(
  supabase: SupabaseClient,
  entityType: "deal" | "prospect",
  entityId: string
) {
  const { data, error } = await supabase
    .from("comments")
    .select("id, entity_type, entity_id, content, mentioned_user_ids, created_at, updated_at, author:profiles(id, full_name, email)")
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return (data ?? []) as unknown as import("./types").Comment[];
}

// ---------- Tâches ----------

const TASK_COLUMNS =
  "id, title, description, type, status, priority, due_date, due_time, reminder, deal_id, prospect_id, created_at, completed_at, assignee:profiles!tasks_assignee_id_fkey(id, full_name, email), deal:deals(id, name), prospect:prospects(id, first_name, last_name)";

export async function getTasksForEntity(
  supabase: SupabaseClient,
  entityType: "deal" | "prospect",
  entityId: string
) {
  const column = entityType === "deal" ? "deal_id" : "prospect_id";
  const { data, error } = await supabase
    .from("tasks")
    .select(TASK_COLUMNS)
    .eq(column, entityId)
    .order("due_date", { ascending: true, nullsFirst: false });

  if (error) throw error;
  return (data ?? []) as unknown as import("./types").Task[];
}

export async function getTasksForAssignee(
  supabase: SupabaseClient,
  assigneeId: string,
  workspaceId: string
) {
  const { data, error } = await supabase
    .from("tasks")
    .select(TASK_COLUMNS)
    .eq("assignee_id", assigneeId)
    .eq("workspace_id", workspaceId)
    .neq("status", "cancelled")
    .order("due_date", { ascending: true, nullsFirst: false });

  if (error) throw error;
  return (data ?? []) as unknown as import("./types").Task[];
}

export async function getTasksByDealIds(supabase: SupabaseClient, dealIds: string[]) {
  if (dealIds.length === 0) return [] as import("./types").Task[];
  const { data, error } = await supabase
    .from("tasks")
    .select(TASK_COLUMNS)
    .in("deal_id", dealIds)
    .neq("status", "cancelled");

  if (error) throw error;
  return (data ?? []) as unknown as import("./types").Task[];
}

export async function getLastActivityDatesByDealIds(
  supabase: SupabaseClient,
  dealIds: string[]
) {
  if (dealIds.length === 0) return {} as Record<string, string>;
  const { data, error } = await supabase
    .from("activities")
    .select("entity_id, created_at")
    .eq("entity_type", "deal")
    .in("entity_id", dealIds)
    .order("created_at", { ascending: false });

  if (error) throw error;
  const lastByDeal: Record<string, string> = {};
  for (const row of data ?? []) {
    if (!lastByDeal[row.entity_id]) lastByDeal[row.entity_id] = row.created_at;
  }
  return lastByDeal;
}

export async function getOpenDealsForOwner(
  supabase: SupabaseClient,
  ownerId: string,
  workspaceId: string
) {
  const { data, error } = await selectDeals(supabase, (columns) =>
    supabase
      .from("deals")
      .select(columns)
      .eq("owner_id", ownerId)
      .eq("workspace_id", workspaceId)
      .eq("status", "open")
      .order("estimated_close_date", { ascending: true, nullsFirst: false })
  );

  if (error) throw error;
  return ((data ?? []) as unknown[]).map((row) =>
    withDealDefaults(row as Record<string, unknown>)
  );
}

// Nombre max d'identifiants injectés dans le filtre .or() ci-dessous — un
// propriétaire avec beaucoup de prospects/affaires (import Pipedrive) peut
// générer une URL de plusieurs dizaines de Ko, que Supabase rejette avec une
// réponse vide (ni JSON ni erreur Postgres lisible, juste un corps vide).
// On se limite donc aux entités les plus récemment créées — largement
// suffisant puisqu'on ne veut au final que les 15 dernières activités.
const RECENT_ACTIVITY_ENTITY_CAP = 150;

export async function getRecentActivityForOwner(
  supabase: SupabaseClient,
  ownerId: string,
  workspaceId: string,
  limit = 15
) {
  // Activité récente sur les affaires et prospects dont l'utilisateur est responsable.
  const [deals, prospects] = await Promise.all([
    supabase
      .from("deals")
      .select("id")
      .eq("owner_id", ownerId)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(RECENT_ACTIVITY_ENTITY_CAP),
    supabase
      .from("prospects")
      .select("id")
      .eq("owner_id", ownerId)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(RECENT_ACTIVITY_ENTITY_CAP),
  ]);

  const dealIds = (deals.data ?? []).map((d) => d.id);
  const prospectIds = (prospects.data ?? []).map((p) => p.id);

  if (dealIds.length === 0 && prospectIds.length === 0) return [];

  const orFilters: string[] = [];
  if (dealIds.length > 0) {
    orFilters.push(`and(entity_type.eq.deal,entity_id.in.(${dealIds.join(",")}))`);
  }
  if (prospectIds.length > 0) {
    orFilters.push(`and(entity_type.eq.prospect,entity_id.in.(${prospectIds.join(",")}))`);
  }

  const { data, error } = await supabase
    .from("activities")
    .select("id, entity_type, entity_id, type, payload, created_at, actor:profiles(id, full_name, email)")
    .or(orFilters.join(","))
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []) as unknown as import("./types").Activity[];
}

// ---------- Historique de communication (e-mails, Fireflies) ----------
// Rattachées à un prospect déjà chargé via getProspectById (filtré par
// workspace) : même raisonnement que activités/notes/commentaires ci-dessus.

const EMAIL_COLUMNS =
  "id, source, external_id, sync_status, direction, from_name, from_address, to_addresses, cc_addresses, subject, preview, body, has_attachments, attachments, thread_id, sent_at, prospect_id, deal_id, deal_association_status";

export async function getEmailsForProspect(supabase: SupabaseClient, prospectId: string) {
  const { data, error } = await supabase
    .from("communication_emails")
    .select(EMAIL_COLUMNS)
    .eq("prospect_id", prospectId)
    .order("sent_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as import("./types").CommunicationEmail[];
}

const MEETING_COLUMNS =
  "id, source, external_id, sync_status, title, meeting_date, duration_minutes, organizer_name, participants, summary, key_points, decisions, action_items, transcript_url, recording_url, prospect_id, deal_id, deal_association_status";

export async function getMeetingsForProspect(supabase: SupabaseClient, prospectId: string) {
  const { data, error } = await supabase
    .from("communication_meetings")
    .select(MEETING_COLUMNS)
    .eq("prospect_id", prospectId)
    .order("meeting_date", { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as import("./types").CommunicationMeeting[];
}

export async function getDealsSummaryForProspect(
  supabase: SupabaseClient,
  prospectId: string
) {
  const { data, error } = await supabase
    .from("deals")
    .select("id, name")
    .eq("prospect_id", prospectId);

  if (error) throw error;
  return (data ?? []) as { id: string; name: string }[];
}
