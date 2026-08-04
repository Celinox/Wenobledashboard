-- ============================================================
-- 0026_productivity_closure.sql
-- Correction Productivity : clôture de tâche avec récapitulatif de temps,
-- ajustement historisé, et épinglage de tables consultées ("Mes tables").
-- Ne touche ni au timer, ni aux pauses, ni à l'historique existant (0025).
-- ============================================================

-- ============================================================
-- A. Temps retenu à la clôture (distinct du temps calculé par le timer)
-- ============================================================
alter table public.productivity_time_entries
  add column if not exists final_duration_seconds integer check (final_duration_seconds is null or final_duration_seconds >= 0),
  add column if not exists adjustment_reason text;

alter table public.productivity_tasks
  add column if not exists final_actual_seconds integer check (final_actual_seconds is null or final_actual_seconds >= 0);

-- ============================================================
-- B. Historique des clôtures (et réouvertures) d'une tâche
-- ============================================================
create table if not exists public.productivity_task_closures (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  task_id uuid not null references public.productivity_tasks(id) on delete cascade,
  closed_by_user_id uuid references public.profiles(id) on delete set null,
  estimated_seconds integer,
  calculated_seconds integer not null default 0,
  final_seconds integer not null default 0,
  adjustment_reason text,
  open_subtasks_count integer not null default 0,
  closed_at timestamptz not null default now(),
  reopened_at timestamptz
);

create index if not exists productivity_task_closures_task_idx on public.productivity_task_closures(task_id, closed_at desc);

alter table public.productivity_task_closures enable row level security;
create policy "productivity_task_closures_all_authenticated" on public.productivity_task_closures
  for all to authenticated using (true) with check (true);

-- ============================================================
-- C. "Mes tables" — épinglage rapide d'une table consultée (cf. section 21)
-- ============================================================
create table if not exists public.productivity_board_pins (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  board_id uuid not null references public.productivity_boards(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id, board_id)
);

alter table public.productivity_board_pins enable row level security;
create policy "productivity_board_pins_all_authenticated" on public.productivity_board_pins
  for all to authenticated using (true) with check (true);
