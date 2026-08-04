-- Module "Projets clients" — Phase 1 (fondations) : projets, responsable
-- principal, sections, tâches hiérarchiques (3 niveaux max), documents
-- importants (mandatés dès la V1, voir cahier des charges section 7),
-- modèles (table minimale seulement).
--
-- Distinct des "Projets internes" (internal_projects) : un projet client
-- correspond toujours à une prestation vendue, jamais à un sujet
-- d'organisation interne de Wenoble. Les deux modules réutilisent des
-- concepts similaires (responsable, statut, priorité, activité) mais restent
-- deux objets métier et deux jeux de tables séparés.
--
-- "Client" = prospects.id, comme pour deals/subscriptions (pas de table
-- companies dans ce projet — convention existante, pas une nouvelle).
--
-- Jalons, dépendances, blocages, commentaires : volontairement exclus de
-- cette phase (Phase 2/3 du cahier des charges).
--
-- RLS : permissive (`using (true)`), même convention que le reste de l'app —
-- le cloisonnement réel est fait côté application (requireActiveWorkspace +
-- vérification systématique du workspace_id sur chaque relation).

create table if not exists public.client_projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_id uuid not null references public.prospects(id) on delete restrict,
  deal_id uuid references public.deals(id) on delete set null,
  -- Réservés pour de futurs modules Propositions/Devis (pas de FK : tables
  -- absentes), même pattern que subscriptions.proposal_id/quote_id.
  proposal_id uuid,
  quote_id uuid,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  template_id uuid,
  name text not null,
  description text,
  objective text,
  expected_outcome text,
  status text not null default 'draft'
    check (status in ('draft', 'to_start', 'in_progress', 'waiting_client', 'at_risk', 'blocked', 'in_validation', 'done', 'abandoned', 'archived')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'critical')),
  -- Un seul responsable principal (terme unique dans toute l'app : "Responsable
  -- du projet") : source de vérité unique, jamais dupliquée dans
  -- client_project_members.
  project_owner_user_id uuid not null references public.profiles(id) on delete restrict,
  client_contact_id uuid references public.prospects(id) on delete set null,
  start_date date,
  due_date date,
  completed_at timestamptz,
  visibility text not null default 'standard'
    check (visibility in ('standard', 'confidential')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists client_projects_workspace_idx on public.client_projects(workspace_id);
create index if not exists client_projects_client_idx on public.client_projects(client_id);
create index if not exists client_projects_owner_idx on public.client_projects(project_owner_user_id);
create index if not exists client_projects_status_idx on public.client_projects(status);

create table if not exists public.client_project_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- "responsable" n'est jamais stocké ici : client_projects.project_owner_user_id
  -- fait foi (pas de deux sources de vérité).
  role text not null default 'contributor'
    check (role in ('contributor', 'observer', 'validator')),
  created_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create index if not exists client_project_members_project_idx on public.client_project_members(project_id);
create index if not exists client_project_members_user_idx on public.client_project_members(user_id);

create table if not exists public.client_project_sections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  name text not null,
  description text,
  position double precision not null default 0,
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists client_project_sections_project_idx on public.client_project_sections(project_id);

create table if not exists public.client_project_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  section_id uuid references public.client_project_sections(id) on delete set null,
  parent_task_id uuid references public.client_project_tasks(id) on delete cascade,
  title text not null,
  description text,
  -- 0 = tâche, 1 = sous-tâche, 2 = sous-sous-tâche. Jamais un 4e niveau.
  depth smallint not null default 0 check (depth in (0, 1, 2)),
  status text not null default 'todo'
    check (status in ('todo', 'in_progress', 'in_review', 'waiting_client', 'blocked', 'done', 'cancelled')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'critical')),
  assignee_user_id uuid references public.profiles(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  start_date date,
  due_date date,
  completed_at timestamptz,
  position double precision not null default 0,
  weight text not null default 'normal' check (weight in ('low', 'normal', 'high')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists client_project_tasks_workspace_idx on public.client_project_tasks(workspace_id);
create index if not exists client_project_tasks_project_idx on public.client_project_tasks(project_id);
create index if not exists client_project_tasks_section_idx on public.client_project_tasks(section_id);
create index if not exists client_project_tasks_parent_idx on public.client_project_tasks(parent_task_id);
create index if not exists client_project_tasks_assignee_idx on public.client_project_tasks(assignee_user_id);
create index if not exists client_project_tasks_status_idx on public.client_project_tasks(status);

create table if not exists public.client_project_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  task_id uuid references public.client_project_tasks(id) on delete set null,
  document_type text not null default 'other'
    check (document_type in ('brief', 'commercial_proposal', 'quote', 'contract', 'specifications', 'presentation', 'mockup', 'strategic_doc', 'meeting_notes', 'client_file', 'deliverable', 'other')),
  name text not null,
  description text,
  file_reference text,
  external_url text,
  status text not null default 'draft'
    check (status in ('draft', 'to_validate', 'validated', 'obsolete', 'archived')),
  is_pinned boolean not null default false,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint client_project_documents_has_source check (file_reference is not null or external_url is not null)
);

create index if not exists client_project_documents_project_idx on public.client_project_documents(project_id);

create table if not exists public.client_project_activity_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid references public.client_projects(id) on delete cascade,
  entity_type text not null check (entity_type in ('project', 'section', 'task', 'document')),
  entity_id uuid not null,
  event_type text not null,
  user_id uuid not null references public.profiles(id) on delete restrict,
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);

create index if not exists client_project_activity_logs_project_idx on public.client_project_activity_logs(project_id);

-- Table minimale : le contenu détaillé des modèles (sections/tâches/jalons
-- pré-remplis) sera développé plus tard (voir cahier des charges section 32).
create table if not exists public.client_project_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  description text,
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.client_projects enable row level security;
alter table public.client_project_members enable row level security;
alter table public.client_project_sections enable row level security;
alter table public.client_project_tasks enable row level security;
alter table public.client_project_documents enable row level security;
alter table public.client_project_activity_logs enable row level security;
alter table public.client_project_templates enable row level security;

create policy "client_projects_all_authenticated" on public.client_projects
  for all to authenticated using (true) with check (true);
create policy "client_project_members_all_authenticated" on public.client_project_members
  for all to authenticated using (true) with check (true);
create policy "client_project_sections_all_authenticated" on public.client_project_sections
  for all to authenticated using (true) with check (true);
create policy "client_project_tasks_all_authenticated" on public.client_project_tasks
  for all to authenticated using (true) with check (true);
create policy "client_project_documents_all_authenticated" on public.client_project_documents
  for all to authenticated using (true) with check (true);
create policy "client_project_activity_logs_all_authenticated" on public.client_project_activity_logs
  for all to authenticated using (true) with check (true);
create policy "client_project_templates_all_authenticated" on public.client_project_templates
  for all to authenticated using (true) with check (true);

create trigger client_projects_set_updated_at
  before update on public.client_projects
  for each row execute function public.set_updated_at();

create trigger client_project_sections_set_updated_at
  before update on public.client_project_sections
  for each row execute function public.set_updated_at();

create trigger client_project_tasks_set_updated_at
  before update on public.client_project_tasks
  for each row execute function public.set_updated_at();

create trigger client_project_documents_set_updated_at
  before update on public.client_project_documents
  for each row execute function public.set_updated_at();

create trigger client_project_templates_set_updated_at
  before update on public.client_project_templates
  for each row execute function public.set_updated_at();
