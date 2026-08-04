-- Module "Projets internes" — Phase 1 (fondations) : projets, DRI, tâches,
-- sous-tâches, membres, activité. Réunions/décisions/blocages/Fireflies sont
-- volontairement exclus de cette phase (voir Phase 2 du cahier des charges).
--
-- Ce module ne gère jamais la production ou les prestations clients — il est
-- strictement réservé à la coordination interne de Wenoble.
--
-- RLS : suit la convention déjà en place dans tout le projet (permissive,
-- `using (true)`) — le cloisonnement réel par workspace est fait côté
-- application via requireActiveWorkspace()/belongsToWorkspace(), comme pour
-- le reste de l'app (voir tâche de durcissement RLS globale déjà trackée
-- séparément).

create table if not exists public.internal_projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  description text,
  objective text,
  expected_outcome text,
  status text not null default 'draft'
    check (status in ('draft', 'to_start', 'in_progress', 'at_risk', 'blocked', 'on_hold', 'done', 'abandoned', 'archived')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'critical')),
  -- Un seul DRI principal : source de vérité unique, jamais dupliquée dans
  -- internal_project_members (section "ne crée pas deux sources de vérité").
  dri_user_id uuid not null references public.profiles(id) on delete restrict,
  backup_dri_user_id uuid references public.profiles(id) on delete set null,
  start_date date,
  due_date date,
  completed_at timestamptz,
  confidentiality_level text not null default 'standard'
    check (confidentiality_level in ('standard', 'confidential')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists internal_projects_workspace_idx on public.internal_projects(workspace_id);
create index if not exists internal_projects_dri_idx on public.internal_projects(dri_user_id);
create index if not exists internal_projects_status_idx on public.internal_projects(status);

create table if not exists public.internal_project_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.internal_projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- "dri" n'est jamais stocké ici : c'est internal_projects.dri_user_id qui
  -- fait foi, pour éviter deux sources de vérité concurrentes.
  role text not null default 'contributor'
    check (role in ('contributor', 'observer')),
  created_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create index if not exists internal_project_members_project_idx on public.internal_project_members(project_id);
create index if not exists internal_project_members_user_idx on public.internal_project_members(user_id);

create table if not exists public.internal_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid references public.internal_projects(id) on delete cascade,
  parent_task_id uuid references public.internal_tasks(id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'todo'
    check (status in ('todo', 'in_progress', 'in_review', 'blocked', 'on_hold', 'done', 'cancelled')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'critical')),
  assignee_user_id uuid references public.profiles(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  start_date date,
  due_date date,
  -- Date de travail personnelle (section 17 "Mon plan") — distincte de
  -- due_date (l'échéance officielle) : la replanification personnelle ne
  -- modifie jamais l'échéance officielle du projet.
  personal_planned_date date,
  completed_at timestamptz,
  effort_estimate numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists internal_tasks_workspace_idx on public.internal_tasks(workspace_id);
create index if not exists internal_tasks_project_idx on public.internal_tasks(project_id);
create index if not exists internal_tasks_parent_idx on public.internal_tasks(parent_task_id);
create index if not exists internal_tasks_assignee_idx on public.internal_tasks(assignee_user_id);
create index if not exists internal_tasks_status_idx on public.internal_tasks(status);

create table if not exists public.internal_activity_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid references public.internal_projects(id) on delete cascade,
  entity_type text not null check (entity_type in ('project', 'task')),
  entity_id uuid not null,
  event_type text not null,
  user_id uuid not null references public.profiles(id) on delete restrict,
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);

create index if not exists internal_activity_logs_project_idx on public.internal_activity_logs(project_id);

alter table public.internal_projects enable row level security;
alter table public.internal_project_members enable row level security;
alter table public.internal_tasks enable row level security;
alter table public.internal_activity_logs enable row level security;

create policy "internal_projects_all_authenticated" on public.internal_projects
  for all to authenticated using (true) with check (true);

create policy "internal_project_members_all_authenticated" on public.internal_project_members
  for all to authenticated using (true) with check (true);

create policy "internal_tasks_all_authenticated" on public.internal_tasks
  for all to authenticated using (true) with check (true);

create policy "internal_activity_logs_all_authenticated" on public.internal_activity_logs
  for all to authenticated using (true) with check (true);

create trigger internal_projects_set_updated_at
  before update on public.internal_projects
  for each row execute function public.set_updated_at();

create trigger internal_tasks_set_updated_at
  before update on public.internal_tasks
  for each row execute function public.set_updated_at();
