-- ============================================================
-- 0009_workspaces.sql
-- PHASE 1 (schéma + migration) de l'architecture multi-workspace.
--
-- Cette migration :
--   - crée workspaces / workspace_members / workspace_invitations /
--     workspace_integrations / workspace_integration_actions ;
--   - ajoute une colonne workspace_id NULLABLE sur les tables métier
--     existantes (PAS de contrainte NOT NULL à ce stade) ;
--   - crée un workspace par défaut "Wenoble" et y rattache TOUTES les
--     données existantes (aucune donnée supprimée ou perdue) ;
--   - ajoute les index recommandés.
--
-- Ce que cette migration NE FAIT PAS (volontairement, phase 2 à venir) :
--   - elle ne rend AUCUNE colonne workspace_id obligatoire (NOT NULL) ;
--   - elle ne modifie AUCUNE requête ni action serveur existante ;
--   - elle ne filtre RIEN par workspace dans les policies RLS des tables
--     déjà existantes (elles restent "using (true) to authenticated",
--     exactement comme avant) ;
--   - elle ne construit ni sélecteur de workspace, ni page d'invitation.
-- Autrement dit : après cette migration, le comportement de l'application
-- est STRICTEMENT INCHANGÉ. C'est un chantier de fondation, pas encore
-- l'isolation elle-même — voir le compte rendu pour la suite.
--
-- À exécuter dans le SQL Editor du dashboard Supabase, APRÈS 0001-0008.
-- ============================================================

-- ============================================================
-- A. Nouvelles tables
-- ============================================================

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  logo_url text,
  owner_user_id uuid references public.profiles(id) on delete set null,
  settings jsonb not null default '{}'::jsonb,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.workspaces enable row level security;
create policy "workspaces_all_authenticated" on public.workspaces
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.workspaces
  for each row execute function public.set_updated_at();

-- ---------- appartenance à un workspace ----------
-- owner_user_id sur workspaces n'est qu'un pointeur informatif vers le
-- propriétaire principal : la table des membres reste la seule source de
-- vérité pour les accès (section 2).
create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member'
    check (role in ('owner', 'admin', 'manager', 'member', 'viewer')),
  status text not null default 'active'
    check (status in ('invited', 'active', 'suspended', 'removed')),
  invited_by_user_id uuid references public.profiles(id) on delete set null,
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (workspace_id, user_id)
);

create index idx_workspace_members_workspace on public.workspace_members(workspace_id, user_id);
create index idx_workspace_members_user on public.workspace_members(user_id);

alter table public.workspace_members enable row level security;
create policy "workspace_members_all_authenticated" on public.workspace_members
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.workspace_members
  for each row execute function public.set_updated_at();

-- ---------- invitations (structure uniquement — pas d'envoi d'e-mail réel) ----------
create table public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  role text not null default 'member'
    check (role in ('admin', 'manager', 'member', 'viewer')),
  invited_by_user_id uuid references public.profiles(id) on delete set null,
  token text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index idx_workspace_invitations_workspace on public.workspace_invitations(workspace_id);
create index idx_workspace_invitations_email on public.workspace_invitations(email);

alter table public.workspace_invitations enable row level security;
create policy "workspace_invitations_all_authenticated" on public.workspace_invitations
  for all to authenticated using (true) with check (true);

-- ---------- intégrations par workspace (Claude / Ubersuggest / Qonto / Pappers) ----------
-- credentials_reference pointe vers un secret stocké ailleurs (variable
-- d'environnement, coffre-fort) — jamais le secret lui-même (section 15).
create table public.workspace_integrations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider text not null check (provider in ('claude', 'ubersuggest', 'qonto', 'pappers', 'other')),
  status text not null default 'inactive' check (status in ('inactive', 'active', 'error')),
  credentials_reference text,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (workspace_id, provider)
);

alter table public.workspace_integrations enable row level security;
create policy "workspace_integrations_all_authenticated" on public.workspace_integrations
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.workspace_integrations
  for each row execute function public.set_updated_at();

-- ---------- journal des appels d'intégration (traçabilité minimale) ----------
create table public.workspace_integration_actions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  deal_id uuid references public.deals(id) on delete set null,
  provider text not null,
  status text not null default 'pending' check (status in ('pending', 'success', 'error')),
  created_at timestamptz not null default now()
);

create index idx_workspace_integration_actions_workspace
  on public.workspace_integration_actions(workspace_id, created_at desc);

alter table public.workspace_integration_actions enable row level security;
create policy "workspace_integration_actions_all_authenticated" on public.workspace_integration_actions
  for all to authenticated using (true) with check (true);

-- ============================================================
-- B. workspace_id (nullable) sur les tables métier existantes
-- ============================================================

alter table public.pipelines add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.pipeline_stages
  add column if not exists workspace_id uuid references public.workspaces(id),
  add column if not exists created_by uuid references public.profiles(id) on delete set null;
alter table public.prospects add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.deals add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.activities add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.notes add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.comments add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.tasks add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.sources add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.deal_stage_transitions add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.communication_emails add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.communication_meetings add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.prospect_emails add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.revenue_objectives add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.subscriptions add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.subscription_amount_history add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.installments add column if not exists workspace_id uuid references public.workspaces(id);
alter table public.payments add column if not exists workspace_id uuid references public.workspaces(id);

-- ============================================================
-- C. Workspace par défaut "Wenoble" + rattachement des données existantes
--    (aucune donnée supprimée ; idempotent si rejoué)
-- ============================================================
do $$
declare
  default_workspace_id uuid;
  first_profile_id uuid;
begin
  select id into default_workspace_id from public.workspaces where slug = 'wenoble';

  if default_workspace_id is null then
    select id into first_profile_id from public.profiles order by created_at asc limit 1;

    insert into public.workspaces (name, slug, owner_user_id)
    values ('Wenoble', 'wenoble', first_profile_id)
    returning id into default_workspace_id;

    -- Tous les profils existants deviennent membres du workspace par défaut :
    -- le premier (créateur présumé) en tant que owner, les autres en admin —
    -- cohérent avec le fonctionnement actuel où tout utilisateur authentifié
    -- a un accès complet (pas de système de rôles à ce jour).
    insert into public.workspace_members (workspace_id, user_id, role, status)
    select
      default_workspace_id,
      p.id,
      case when p.id = first_profile_id then 'owner' else 'admin' end,
      'active'
    from public.profiles p
    on conflict (workspace_id, user_id) do nothing;
  end if;

  update public.pipelines set workspace_id = default_workspace_id where workspace_id is null;
  update public.pipeline_stages set workspace_id = default_workspace_id where workspace_id is null;
  update public.prospects set workspace_id = default_workspace_id where workspace_id is null;
  update public.deals set workspace_id = default_workspace_id where workspace_id is null;
  update public.activities set workspace_id = default_workspace_id where workspace_id is null;
  update public.notes set workspace_id = default_workspace_id where workspace_id is null;
  update public.comments set workspace_id = default_workspace_id where workspace_id is null;
  update public.tasks set workspace_id = default_workspace_id where workspace_id is null;
  update public.sources set workspace_id = default_workspace_id where workspace_id is null;
  update public.deal_stage_transitions set workspace_id = default_workspace_id where workspace_id is null;
  update public.communication_emails set workspace_id = default_workspace_id where workspace_id is null;
  update public.communication_meetings set workspace_id = default_workspace_id where workspace_id is null;
  update public.prospect_emails set workspace_id = default_workspace_id where workspace_id is null;
  update public.revenue_objectives set workspace_id = default_workspace_id where workspace_id is null;
  update public.subscriptions set workspace_id = default_workspace_id where workspace_id is null;
  update public.subscription_amount_history set workspace_id = default_workspace_id where workspace_id is null;
  update public.installments set workspace_id = default_workspace_id where workspace_id is null;
  update public.payments set workspace_id = default_workspace_id where workspace_id is null;

  -- Étapes créées avant cette migration : pas d'auteur connu, laissé à null
  -- (created_by restera nullable, comme documenté en section 6 — la
  -- traçabilité ne s'applique qu'aux nouvelles créations).
end $$;

-- ============================================================
-- D. Contrainte de source par workspace (section 13)
--    Toutes les sources appartiennent désormais au même workspace par défaut,
--    donc ce changement de contrainte est sans effet observable aujourd'hui —
--    il ne fait que préparer la vraie isolation multi-workspace.
-- ============================================================
drop index if exists public.idx_sources_name_unique;
create unique index idx_sources_workspace_name_unique
  on public.sources (workspace_id, lower(btrim(name)));

-- ============================================================
-- E. Index recommandés (section 18)
-- ============================================================
create index idx_pipelines_workspace on public.pipelines(workspace_id);
create index idx_pipeline_stages_workspace on public.pipeline_stages(workspace_id);
create index idx_prospects_workspace on public.prospects(workspace_id);
create index idx_deals_workspace on public.deals(workspace_id);
create index idx_activities_workspace on public.activities(workspace_id);
create index idx_notes_workspace on public.notes(workspace_id);
create index idx_comments_workspace on public.comments(workspace_id);
create index idx_tasks_workspace on public.tasks(workspace_id);
create index idx_sources_workspace on public.sources(workspace_id);
create index idx_deal_stage_transitions_workspace on public.deal_stage_transitions(workspace_id);
create index idx_communication_emails_workspace on public.communication_emails(workspace_id);
create index idx_communication_meetings_workspace on public.communication_meetings(workspace_id);
create index idx_prospect_emails_workspace on public.prospect_emails(workspace_id);
create index idx_revenue_objectives_workspace on public.revenue_objectives(workspace_id);
create index idx_subscriptions_workspace on public.subscriptions(workspace_id);
create index idx_installments_workspace on public.installments(workspace_id);
create index idx_payments_workspace on public.payments(workspace_id);

create index idx_deals_workspace_owner on public.deals(workspace_id, owner_id);
create index idx_deals_workspace_stage on public.deals(workspace_id, stage_id);
create index idx_tasks_workspace_assignee_status on public.tasks(workspace_id, assignee_id, status);
