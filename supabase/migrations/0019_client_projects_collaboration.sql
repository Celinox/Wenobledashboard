-- Module "Projets clients" — Phase 2 : transforme la tâche en véritable
-- espace de travail collaboratif. Étend proprement le socle posé en 0018
-- (mêmes conventions : RLS permissive, workspace_id partout, jamais deux
-- sources de vérité).
--
-- Jalons, dépendances, blocages, commentaires de tâche : nouvelles tables.
-- Documents : la table existante client_project_documents (0018) est
-- réutilisée telle quelle (elle a déjà task_id, file_reference, external_url)
-- plutôt que d'en créer une seconde — on l'enrichit avec mime_type/size/
-- source_type pour supporter un vrai dépôt de fichier, en plus des liens.

alter table public.client_project_documents
  add column if not exists mime_type text,
  add column if not exists size_bytes bigint,
  add column if not exists source_type text not null default 'link'
    check (source_type in ('link', 'upload'));

-- Critères de validation : liste facultative, distincte de la description,
-- affichée sous forme de checklist dans la fiche de tâche.
alter table public.client_project_tasks
  add column if not exists validation_criteria text;

create table if not exists public.client_project_milestones (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  section_id uuid references public.client_project_sections(id) on delete set null,
  name text not null,
  description text,
  owner_user_id uuid references public.profiles(id) on delete set null,
  status text not null default 'upcoming'
    check (status in ('upcoming', 'in_progress', 'reached', 'late', 'abandoned')),
  due_date date,
  completed_at timestamptz,
  validation_comment text,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists client_project_milestones_project_idx on public.client_project_milestones(project_id);

-- Table de jonction : quelles tâches sont associées à quel jalon (plusieurs
-- tâches par jalon, une tâche peut concerner plusieurs jalons).
create table if not exists public.client_project_milestone_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  milestone_id uuid not null references public.client_project_milestones(id) on delete cascade,
  task_id uuid not null references public.client_project_tasks(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (milestone_id, task_id)
);

create table if not exists public.client_project_task_dependencies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  task_id uuid not null references public.client_project_tasks(id) on delete cascade,
  depends_on_task_id uuid not null references public.client_project_tasks(id) on delete cascade,
  dependency_type text not null default 'blocks'
    check (dependency_type in ('blocks', 'blocked_by')),
  created_at timestamptz not null default now(),
  constraint client_project_task_dependencies_no_self check (task_id <> depends_on_task_id),
  unique (task_id, depends_on_task_id)
);

create index if not exists client_project_task_dependencies_task_idx on public.client_project_task_dependencies(task_id);
create index if not exists client_project_task_dependencies_depends_on_idx on public.client_project_task_dependencies(depends_on_task_id);

create table if not exists public.client_project_blockers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  task_id uuid references public.client_project_tasks(id) on delete cascade,
  title text not null,
  description text,
  blocker_type text not null default 'other'
    check (blocker_type in ('waiting_client', 'validation', 'missing_access', 'missing_information', 'technical_issue', 'dependency', 'resource_unavailable', 'internal_decision', 'other')),
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high', 'critical')),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'on_hold', 'resolved', 'accepted', 'abandoned')),
  owner_user_id uuid references public.profiles(id) on delete set null,
  resolver_user_id uuid references public.profiles(id) on delete set null,
  impact text,
  next_action text,
  detected_at timestamptz not null default now(),
  target_resolution_date date,
  resolved_at timestamptz,
  resolution text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists client_project_blockers_project_idx on public.client_project_blockers(project_id);
create index if not exists client_project_blockers_task_idx on public.client_project_blockers(task_id);
create index if not exists client_project_blockers_status_idx on public.client_project_blockers(status);

create table if not exists public.client_project_task_comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  task_id uuid not null references public.client_project_tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete restrict,
  parent_comment_id uuid references public.client_project_task_comments(id) on delete cascade,
  content text not null,
  mentioned_user_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists client_project_task_comments_task_idx on public.client_project_task_comments(task_id);

alter table public.client_project_milestones enable row level security;
alter table public.client_project_milestone_tasks enable row level security;
alter table public.client_project_task_dependencies enable row level security;
alter table public.client_project_blockers enable row level security;
alter table public.client_project_task_comments enable row level security;

create policy "client_project_milestones_all_authenticated" on public.client_project_milestones
  for all to authenticated using (true) with check (true);
create policy "client_project_milestone_tasks_all_authenticated" on public.client_project_milestone_tasks
  for all to authenticated using (true) with check (true);
create policy "client_project_task_dependencies_all_authenticated" on public.client_project_task_dependencies
  for all to authenticated using (true) with check (true);
create policy "client_project_blockers_all_authenticated" on public.client_project_blockers
  for all to authenticated using (true) with check (true);
create policy "client_project_task_comments_all_authenticated" on public.client_project_task_comments
  for all to authenticated using (true) with check (true);

create trigger client_project_milestones_set_updated_at
  before update on public.client_project_milestones
  for each row execute function public.set_updated_at();

create trigger client_project_blockers_set_updated_at
  before update on public.client_project_blockers
  for each row execute function public.set_updated_at();

create trigger client_project_task_comments_set_updated_at
  before update on public.client_project_task_comments
  for each row execute function public.set_updated_at();

-- Stockage réel des documents de projets clients — bucket PRIVÉ (contrairement
-- à "avatars") : un membre d'un autre workspace ne doit jamais pouvoir
-- accéder à un fichier, même en devinant l'URL. L'app génère des URL
-- signées à la demande (courte durée de vie) plutôt que de servir les
-- fichiers publiquement. Convention de chemin : {workspace_id}/{...}.
insert into storage.buckets (id, name, public, file_size_limit)
values ('client-project-files', 'client-project-files', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;

drop policy if exists "client_project_files_workspace_members" on storage.objects;
create policy "client_project_files_workspace_members"
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'client-project-files'
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id::text = (storage.foldername(name))[1]
        and wm.user_id = auth.uid()
        and wm.status = 'active'
    )
  )
  with check (
    bucket_id = 'client-project-files'
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id::text = (storage.foldername(name))[1]
        and wm.user_id = auth.uid()
        and wm.status = 'active'
    )
  );
