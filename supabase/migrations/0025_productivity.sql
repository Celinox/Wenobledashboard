-- ============================================================
-- 0025_productivity.sql
-- Module Productivity : une table de tâches personnelles par membre et par
-- workspace, avec timer fiable côté serveur. Indépendant de Mon travail
-- commercial/interne/client et des projets — une tâche Productivity ne
-- duplique jamais automatiquement une tâche d'un autre module ; le lien
-- (`linked_entity_type`/`linked_entity_id`) reste facultatif et informatif.
-- ============================================================

-- ============================================================
-- A. Une table par utilisateur, par workspace
-- ============================================================
create table if not exists public.productivity_boards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  visibility text not null default 'private'
    check (visibility in ('private', 'team', 'managers', 'selected')),
  configuration jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, owner_user_id)
);

alter table public.productivity_boards enable row level security;
create policy "productivity_boards_all_authenticated" on public.productivity_boards
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.productivity_boards
  for each row execute function public.set_updated_at();

-- Auto-création de la table personnelle à l'arrivée d'un membre.
create or replace function public.create_productivity_board()
returns trigger as $$
begin
  insert into public.productivity_boards (workspace_id, owner_user_id)
  values (new.workspace_id, new.user_id)
  on conflict (workspace_id, owner_user_id) do nothing;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists workspace_member_created_productivity_board on public.workspace_members;
create trigger workspace_member_created_productivity_board
  after insert on public.workspace_members
  for each row execute function public.create_productivity_board();

-- Backfill des membres existants.
insert into public.productivity_boards (workspace_id, owner_user_id)
select workspace_id, user_id from public.workspace_members
on conflict (workspace_id, owner_user_id) do nothing;

-- ============================================================
-- B. Catégories personnelles
-- ============================================================
create table if not exists public.productivity_categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists productivity_categories_owner_idx on public.productivity_categories(workspace_id, owner_user_id);

alter table public.productivity_categories enable row level security;
create policy "productivity_categories_all_authenticated" on public.productivity_categories
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.productivity_categories
  for each row execute function public.set_updated_at();

-- ============================================================
-- C. Tâches personnelles (+ sous-tâches via parent_task_id, un seul niveau)
-- ============================================================
create table if not exists public.productivity_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  board_id uuid not null references public.productivity_boards(id) on delete cascade,
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  created_by_user_id uuid not null references public.profiles(id) on delete set null,
  parent_task_id uuid references public.productivity_tasks(id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'paused', 'done', 'cancelled')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  planned_date date,
  planned_time time,
  due_date date,
  estimated_minutes integer check (estimated_minutes is null or estimated_minutes >= 0),
  notes text,
  category_id uuid references public.productivity_categories(id) on delete set null,
  linked_entity_type text,
  linked_entity_id uuid,
  position double precision not null default 0,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists productivity_tasks_board_idx on public.productivity_tasks(board_id);
create index if not exists productivity_tasks_parent_idx on public.productivity_tasks(parent_task_id);

alter table public.productivity_tasks enable row level security;
create policy "productivity_tasks_all_authenticated" on public.productivity_tasks
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.productivity_tasks
  for each row execute function public.set_updated_at();

-- Un seul niveau de sous-tâche : une sous-tâche ne peut pas avoir elle-même
-- de sous-tâche (cf. section 10 du prompt).
create or replace function public.check_productivity_task_depth()
returns trigger as $$
declare
  grandparent uuid;
begin
  if new.parent_task_id is not null then
    select parent_task_id into grandparent from public.productivity_tasks where id = new.parent_task_id;
    if grandparent is not null then
      raise exception 'productivity_tasks: la hiérarchie est limitée à un niveau de sous-tâche';
    end if;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists productivity_tasks_depth_check on public.productivity_tasks;
create trigger productivity_tasks_depth_check
  before insert or update of parent_task_id on public.productivity_tasks
  for each row execute function public.check_productivity_task_depth();

-- ============================================================
-- D. Accès explicites à une table (au-delà de la visibilité globale)
-- ============================================================
create table if not exists public.productivity_board_permissions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  board_id uuid not null references public.productivity_boards(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  permission text not null check (permission in ('view', 'comment', 'create_task', 'edit', 'manage')),
  granted_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (board_id, user_id, permission)
);

alter table public.productivity_board_permissions enable row level security;
create policy "productivity_board_permissions_all_authenticated" on public.productivity_board_permissions
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.productivity_board_permissions
  for each row execute function public.set_updated_at();

-- ============================================================
-- E. Sessions de temps (timer + manuel + correction)
-- ============================================================
create table if not exists public.productivity_time_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  task_id uuid not null references public.productivity_tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  entry_type text not null default 'timer' check (entry_type in ('timer', 'manual', 'correction')),
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'cancelled')),
  started_at timestamptz not null default now(),
  stopped_at timestamptz,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists productivity_time_entries_task_idx on public.productivity_time_entries(task_id);
create index if not exists productivity_time_entries_user_idx on public.productivity_time_entries(user_id, workspace_id);

-- Un seul timer actif (statut 'active' ou 'paused') par utilisateur et par
-- workspace — contrainte serveur, pas seulement une vérification frontend
-- (cf. section 15/35 du prompt).
create unique index if not exists productivity_time_entries_one_active_idx
  on public.productivity_time_entries(workspace_id, user_id)
  where status in ('active', 'paused');

alter table public.productivity_time_entries enable row level security;
create policy "productivity_time_entries_all_authenticated" on public.productivity_time_entries
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.productivity_time_entries
  for each row execute function public.set_updated_at();

create table if not exists public.productivity_time_entry_pauses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  time_entry_id uuid not null references public.productivity_time_entries(id) on delete cascade,
  paused_at timestamptz not null default now(),
  resumed_at timestamptz,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  created_at timestamptz not null default now()
);

create index if not exists productivity_time_entry_pauses_entry_idx on public.productivity_time_entry_pauses(time_entry_id);

alter table public.productivity_time_entry_pauses enable row level security;
create policy "productivity_time_entry_pauses_all_authenticated" on public.productivity_time_entry_pauses
  for all to authenticated using (true) with check (true);

create table if not exists public.productivity_time_entry_audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  time_entry_id uuid not null references public.productivity_time_entries(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  old_value jsonb,
  new_value jsonb,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists productivity_time_entry_audit_logs_entry_idx on public.productivity_time_entry_audit_logs(time_entry_id);

alter table public.productivity_time_entry_audit_logs enable row level security;
create policy "productivity_time_entry_audit_logs_all_authenticated" on public.productivity_time_entry_audit_logs
  for all to authenticated using (true) with check (true);

-- ============================================================
-- F. Permissions RBAC (catalogue existant — migration 0022)
-- ============================================================
insert into public.permissions (key, module, action, scope_type, description, is_sensitive) values
  ('productivity.team.view', 'productivity', 'team_view', 'team', 'Consulter les tables Productivity de l’équipe', false),
  ('productivity.task.edit_others', 'productivity', 'edit_others', 'team', 'Modifier les tâches d’un autre membre', true),
  ('productivity.task.assign_others', 'productivity', 'assign_others', 'team', 'Ajouter une tâche à un autre membre', false),
  ('productivity.time.view_others', 'productivity', 'time_view_others', 'team', 'Consulter le temps d’un autre membre', true),
  ('productivity.time.export', 'productivity', 'time_export', 'workspace', 'Exporter les sessions de temps', true)
on conflict (key) do nothing;

insert into public.workspace_role_permissions (workspace_id, role_id, permission_id, scope)
select wr.workspace_id, wr.id, p.id, 'workspace'
from public.workspace_roles wr
cross join public.permissions p
where wr.role_key in ('owner', 'admin')
  and p.module = 'productivity'
on conflict (role_id, permission_id) do nothing;

insert into public.workspace_role_permissions (workspace_id, role_id, permission_id, scope)
select wr.workspace_id, wr.id, p.id, 'team'
from public.workspace_roles wr
join public.permissions p on p.key in ('productivity.team.view', 'productivity.task.assign_others')
where wr.role_key = 'manager'
on conflict (role_id, permission_id) do nothing;
