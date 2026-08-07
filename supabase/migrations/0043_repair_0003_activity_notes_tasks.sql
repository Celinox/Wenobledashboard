-- ============================================================
-- 0043_repair_0003_activity_notes_tasks.sql
-- Répare une exécution partielle de 0003_activity_notes_tasks.sql (ex. :
-- "relation deal_collaborators already exists" qui a interrompu le script
-- avant de créer activities/notes/comments/tasks). Ce script est idempotent
-- — sûr à rejouer même si tout ou partie de 0003 est déjà en place.
-- ============================================================

-- ---------- champs additionnels : deals ----------
alter table public.deals
  add column if not exists currency text not null default 'EUR',
  add column if not exists probability smallint check (probability between 0 and 100),
  add column if not exists priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  add column if not exists source text;

-- ---------- champs additionnels : prospects ----------
alter table public.prospects
  add column if not exists status text not null default 'active'
    check (status in ('active', 'inactive', 'lost')),
  add column if not exists source text,
  add column if not exists location text,
  add column if not exists last_contacted_at timestamptz,
  add column if not exists next_follow_up_at timestamptz;

-- ---------- collaborateurs associés à une affaire ----------
create table if not exists public.deal_collaborators (
  deal_id uuid not null references public.deals(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (deal_id, profile_id)
);

-- ---------- fil d'activité (deal | prospect) ----------
create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('deal', 'prospect')),
  entity_id uuid not null,
  actor_id uuid references public.profiles(id) on delete set null,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_activities_entity on public.activities(entity_type, entity_id, created_at desc);

-- ---------- notes internes (deal | prospect) ----------
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('deal', 'prospect')),
  entity_id uuid not null,
  author_id uuid references public.profiles(id) on delete set null,
  content text not null,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_notes_entity on public.notes(entity_type, entity_id, created_at desc);
drop trigger if exists set_updated_at on public.notes;
create trigger set_updated_at
  before update on public.notes for each row execute function public.set_updated_at();

-- ---------- commentaires collaboratifs (deal | prospect) ----------
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('deal', 'prospect')),
  entity_id uuid not null,
  author_id uuid references public.profiles(id) on delete set null,
  content text not null,
  mentioned_user_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_comments_entity on public.comments(entity_type, entity_id, created_at desc);
drop trigger if exists set_updated_at on public.comments;
create trigger set_updated_at
  before update on public.comments for each row execute function public.set_updated_at();

-- ---------- tâches et relances ----------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  type text not null default 'other'
    check (type in ('call', 'email', 'meeting', 'follow_up', 'preparation', 'internal', 'other')),
  assignee_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'todo'
    check (status in ('todo', 'in_progress', 'done', 'cancelled')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  due_date date,
  due_time time,
  reminder text not null default 'none'
    check (reminder in ('none', 'at_time', '15min', '1hour', '1day')),
  deal_id uuid references public.deals(id) on delete cascade,
  prospect_id uuid references public.prospects(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz,
  completed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tasks_assignee on public.tasks(assignee_id);
create index if not exists idx_tasks_deal on public.tasks(deal_id);
create index if not exists idx_tasks_prospect on public.tasks(prospect_id);
create index if not exists idx_tasks_due_date on public.tasks(due_date);
drop trigger if exists set_updated_at on public.tasks;
create trigger set_updated_at
  before update on public.tasks for each row execute function public.set_updated_at();

-- ============================================================
-- RLS : mêmes règles que 0001 (outil interne partagé)
-- ============================================================
alter table public.deal_collaborators enable row level security;
alter table public.activities enable row level security;
alter table public.notes enable row level security;
alter table public.comments enable row level security;
alter table public.tasks enable row level security;

drop policy if exists "deal_collaborators_all_authenticated" on public.deal_collaborators;
create policy "deal_collaborators_all_authenticated" on public.deal_collaborators
  for all to authenticated using (true) with check (true);

drop policy if exists "activities_all_authenticated" on public.activities;
create policy "activities_all_authenticated" on public.activities
  for all to authenticated using (true) with check (true);

drop policy if exists "notes_all_authenticated" on public.notes;
create policy "notes_all_authenticated" on public.notes
  for all to authenticated using (true) with check (true);

drop policy if exists "comments_all_authenticated" on public.comments;
create policy "comments_all_authenticated" on public.comments
  for all to authenticated using (true) with check (true);

drop policy if exists "tasks_all_authenticated" on public.tasks;
create policy "tasks_all_authenticated" on public.tasks
  for all to authenticated using (true) with check (true);
