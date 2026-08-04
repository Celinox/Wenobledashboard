-- Module "Projets clients" — participants de tâche (distincts du responsable
-- principal, déjà porté par client_project_tasks.assignee_user_id) et champs
-- personnalisés par projet.

create table if not exists public.client_project_task_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  task_id uuid not null references public.client_project_tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'contributor'
    check (role in ('contributor', 'consulted', 'observer', 'validator')),
  created_at timestamptz not null default now(),
  unique (task_id, user_id)
);

create index if not exists client_project_task_members_task_idx on public.client_project_task_members(task_id);
create index if not exists client_project_task_members_user_idx on public.client_project_task_members(user_id);

alter table public.client_project_task_members enable row level security;
create policy "client_project_task_members_all_authenticated" on public.client_project_task_members
  for all to authenticated using (true) with check (true);

-- Champs personnalisés : définis au niveau du projet (le niveau "modèle" est
-- préparé via template_id, nullable, mais pas encore exploité par l'UI).
create table if not exists public.client_project_custom_fields (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid references public.client_projects(id) on delete cascade,
  template_id uuid,
  name text not null,
  description text,
  field_type text not null
    check (field_type in ('text', 'long_text', 'number', 'amount', 'percent', 'date', 'checkbox', 'select', 'user')),
  options jsonb not null default '[]',
  default_value jsonb,
  is_required boolean not null default false,
  position double precision not null default 0,
  show_in_list boolean not null default false,
  show_in_detail boolean not null default true,
  is_active boolean not null default true,
  created_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint client_project_custom_fields_scope check (project_id is not null or template_id is not null)
);

create index if not exists client_project_custom_fields_project_idx on public.client_project_custom_fields(project_id);

alter table public.client_project_custom_fields enable row level security;
create policy "client_project_custom_fields_all_authenticated" on public.client_project_custom_fields
  for all to authenticated using (true) with check (true);

create trigger client_project_custom_fields_set_updated_at
  before update on public.client_project_custom_fields
  for each row execute function public.set_updated_at();

-- Valeurs typées (une colonne par nature de donnée) : permet un tri/filtre
-- fiable, contrairement à un stockage générique en texte.
create table if not exists public.client_project_task_custom_values (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  task_id uuid not null references public.client_project_tasks(id) on delete cascade,
  custom_field_id uuid not null references public.client_project_custom_fields(id) on delete cascade,
  value_text text,
  value_number numeric,
  value_date date,
  value_boolean boolean,
  value_json jsonb,
  updated_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (task_id, custom_field_id)
);

create index if not exists client_project_task_custom_values_task_idx on public.client_project_task_custom_values(task_id);
create index if not exists client_project_task_custom_values_field_idx on public.client_project_task_custom_values(custom_field_id);

alter table public.client_project_task_custom_values enable row level security;
create policy "client_project_task_custom_values_all_authenticated" on public.client_project_task_custom_values
  for all to authenticated using (true) with check (true);

create trigger client_project_task_custom_values_set_updated_at
  before update on public.client_project_task_custom_values
  for each row execute function public.set_updated_at();
