-- ============================================================
-- 0033_productivity_calendar_link.sql
-- Synchronisation Productivity ↔ Calendrier — première tranche : modèle de
-- données + synchro Productivity → Calendrier uniquement (la synchro
-- Calendrier → Productivity à l'heure précise, le retrait et la conversion
-- événement→tâche sont des tranches suivantes, décision explicite pour ne
-- pas tout livrer d'un bloc après l'incident de la migration précédente).
--
-- `calendar_events.linked_entity_type/linked_entity_id` et
-- `productivity_tasks.planned_time` existaient déjà (migrations 0025/0027) —
-- rien à recréer, seulement à compléter et à brancher.
-- ============================================================

-- ---------- calendar_events : autoriser event_kind = 'task' ----------
alter table public.calendar_events drop constraint if exists calendar_events_event_kind_check;
alter table public.calendar_events add constraint calendar_events_event_kind_check
  check (event_kind in ('event', 'absence', 'task'));

-- ---------- productivity_tasks : préférence de synchronisation ----------
-- Par défaut false : une tâche n'apparaît dans le calendrier que si
-- l'utilisateur l'a explicitement demandé (cf. contre-indication "ne pas
-- synchroniser automatiquement toutes les tâches").
alter table public.productivity_tasks add column if not exists calendar_sync_enabled boolean not null default false;

-- ---------- contrainte anti-doublon (§16) ----------
-- Une seule représentation calendrier ACTIVE (non annulée) par tâche liée.
create unique index if not exists idx_calendar_events_task_link
  on public.calendar_events(workspace_id, linked_entity_type, linked_entity_id)
  where linked_entity_type = 'productivity_task' and cancelled_at is null;
