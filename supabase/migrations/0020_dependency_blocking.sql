-- Module "Projets clients" — logique de blocage automatique par dépendance.
-- L'état de disponibilité (dependency_blocked) est distinct du statut métier
-- de la tâche : une tâche peut rester "À faire" tout en étant "bloquée par
-- une dépendance". Calcul entièrement recalculé côté serveur (actions.ts).

alter table public.client_project_tasks
  add column if not exists dependency_blocked boolean not null default false,
  add column if not exists needs_dependency_review boolean not null default false,
  add column if not exists force_started_at timestamptz,
  add column if not exists force_started_by uuid references public.profiles(id) on delete set null,
  add column if not exists force_start_reason text;

create index if not exists client_project_tasks_dependency_blocked_idx
  on public.client_project_tasks(dependency_blocked) where dependency_blocked;

-- Décision explicite requise lorsqu'une tâche bloquante est annulée : on ne
-- considère jamais une dépendance annulée comme automatiquement satisfaite.
alter table public.client_project_task_dependencies
  add column if not exists cancelled_decision text
    check (cancelled_decision in ('removed', 'accepted', 'kept_blocked')),
  add column if not exists decision_by uuid references public.profiles(id) on delete set null,
  add column if not exists decision_at timestamptz,
  add column if not exists decision_note text;
