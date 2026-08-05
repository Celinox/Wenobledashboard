-- ============================================================
-- 0037_pipedrive_import_schema.sql
-- Extension du schéma pour accueillir une importation complète et fidèle
-- des données Pipedrive (organisations, personnes, affaires, pipelines,
-- étapes, notes, activités, leads). Chaque table gagne un identifiant
-- Pipedrive stable (unique) pour rendre l'import idempotent (ré-exécutable
-- sans dupliquer), et un `custom_fields jsonb` pour ne perdre aucune valeur
-- de champ personnalisé Pipedrive même sans colonne dédiée.
-- ============================================================

-- ---------- companies (Pipedrive: organizations) ----------
alter table public.companies
  add column if not exists pipedrive_org_id bigint,
  add column if not exists website text,
  add column if not exists linkedin text,
  add column if not exists industry text,
  add column if not exists annual_revenue numeric,
  add column if not exists employee_count integer,
  add column if not exists address text,
  add column if not exists custom_fields jsonb not null default '{}'::jsonb;
create unique index if not exists idx_companies_pipedrive_org_id
  on public.companies(workspace_id, pipedrive_org_id) where pipedrive_org_id is not null;

-- ---------- prospects (Pipedrive: persons) ----------
alter table public.prospects
  add column if not exists pipedrive_person_id bigint,
  add column if not exists labels text[] not null default '{}'::text[],
  add column if not exists custom_fields jsonb not null default '{}'::jsonb;
create unique index if not exists idx_prospects_pipedrive_person_id
  on public.prospects(pipedrive_person_id) where pipedrive_person_id is not null;

-- numéros de téléphone secondaires (Pipedrive autorise plusieurs téléphones
-- par personne ; prospects.phone ne garde que le principal, comme pour
-- prospect_emails déjà en place pour les e-mails secondaires).
create table if not exists public.prospect_phones (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid not null references public.prospects(id) on delete cascade,
  phone text not null,
  label text,
  created_at timestamptz not null default now(),
  unique (prospect_id, phone)
);
alter table public.prospect_phones enable row level security;
drop policy if exists "prospect_phones_all_authenticated" on public.prospect_phones;
create policy "prospect_phones_all_authenticated" on public.prospect_phones
  for all to authenticated using (true) with check (true);

-- ---------- pipelines / pipeline_stages (Pipedrive: pipelines / stages) ----------
alter table public.pipelines
  add column if not exists pipedrive_pipeline_id bigint;
create unique index if not exists idx_pipelines_pipedrive_id
  on public.pipelines(workspace_id, pipedrive_pipeline_id) where pipedrive_pipeline_id is not null;

alter table public.pipeline_stages
  add column if not exists pipedrive_stage_id bigint;
create unique index if not exists idx_pipeline_stages_pipedrive_id
  on public.pipeline_stages(pipedrive_stage_id) where pipedrive_stage_id is not null;

-- ---------- deals (Pipedrive: deals) ----------
alter table public.deals
  add column if not exists pipedrive_deal_id bigint,
  add column if not exists origin text,
  add column if not exists channel text,
  add column if not exists acv numeric,
  add column if not exists arr numeric,
  add column if not exists mrr numeric,
  add column if not exists labels text[] not null default '{}'::text[],
  add column if not exists custom_fields jsonb not null default '{}'::jsonb;
create unique index if not exists idx_deals_pipedrive_id
  on public.deals(pipedrive_deal_id) where pipedrive_deal_id is not null;

-- ---------- notes (Pipedrive: notes — table generique entity_type/entity_id déjà en place) ----------
alter table public.notes
  add column if not exists pipedrive_note_id bigint;
create unique index if not exists idx_notes_pipedrive_id
  on public.notes(pipedrive_note_id) where pipedrive_note_id is not null;

-- ---------- tasks (Pipedrive: activities) ----------
alter table public.tasks
  add column if not exists pipedrive_activity_id bigint,
  -- libellé Pipedrive brut (call/meeting/task/deadline/email/lunch/...) conservé
  -- tel quel : le `type` de Wenoble a un jeu de valeurs plus restreint, on ne
  -- veut jamais perdre l'information d'origine même si elle est "aplatie"
  -- vers le type Wenoble le plus proche pour l'affichage existant.
  add column if not exists pipedrive_type text;
create unique index if not exists idx_tasks_pipedrive_id
  on public.tasks(pipedrive_activity_id) where pipedrive_activity_id is not null;

-- ---------- leads (Pipedrive: leads — aucun équivalent Wenoble existant) ----------
-- Un "lead" Pipedrive n'a pas d'étape de pipeline et précède la création
-- d'une affaire : conservé tel quel dans sa propre table plutôt que forcé
-- dans le modèle "prospect" (qui, dans Wenoble, désigne déjà le contact).
-- Pas d'écran dédié construit dans cette tranche — données importées et
-- consultables via SQL/API en attendant une éventuelle UI "Leads".
create table if not exists public.pipedrive_leads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  pipedrive_lead_id text not null, -- Pipedrive utilise un UUID pour les leads, pas un entier
  title text not null,
  value numeric,
  currency text,
  prospect_id uuid references public.prospects(id) on delete set null,
  company_id uuid references public.companies(id) on delete set null,
  owner_id uuid references public.profiles(id) on delete set null,
  source_name text,
  origin text,
  channel text,
  was_seen boolean not null default false,
  is_archived boolean not null default false,
  expected_close_date date,
  custom_fields jsonb not null default '{}'::jsonb,
  pipedrive_add_time timestamptz,
  pipedrive_update_time timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, pipedrive_lead_id)
);
alter table public.pipedrive_leads enable row level security;
drop policy if exists "pipedrive_leads_all_authenticated" on public.pipedrive_leads;
create policy "pipedrive_leads_all_authenticated" on public.pipedrive_leads
  for all to authenticated using (true) with check (true);
create index if not exists idx_pipedrive_leads_workspace on public.pipedrive_leads(workspace_id);
