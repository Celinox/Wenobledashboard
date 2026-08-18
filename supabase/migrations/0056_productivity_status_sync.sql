-- Solidification Projets Clients — P4 : synchronisation de statut
-- Projet Client ↔ Productivity (sens unique Projet → Productivity, jamais
-- l'inverse — la clôture manuelle explicite existe déjà côté application
-- via finalizeSourceTask, cf. src/lib/productivity/links.ts).
--
-- Règle volontairement conservatrice pour ne jamais corrompre un suivi de
-- temps en cours : on ne touche jamais une entrée Productivity dont le
-- statut est 'in_progress' ou 'paused' (session active/en pause) — la
-- fermer proprement nécessite d'arrêter le chronomètre et de calculer la
-- durée finale, une logique applicative (closeTask), pas un trigger SQL.
-- Étend le même mécanisme que la synchro titre/archivage (migration 0029),
-- même trigger, même sens, aucun risque de boucle (productivity_tasks n'a
-- aucun trigger écrivant vers client_project_tasks).

begin;

create or replace function public.sync_productivity_status_from_client_task()
returns trigger as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'done' then
      update public.productivity_tasks
      set status = 'done', completed_at = coalesce(completed_at, now())
      where linked_entity_type = 'client_project_task'
        and linked_entity_id = new.id
        and archived_at is null
        and status not in ('in_progress', 'paused', 'done');
    elsif old.status = 'done' then
      -- Réouverture côté projet : la tâche personnelle redevient à faire,
      -- jamais automatiquement "en cours" (l'utilisateur décide quand il reprend).
      update public.productivity_tasks
      set status = 'todo', completed_at = null
      where linked_entity_type = 'client_project_task'
        and linked_entity_id = new.id
        and archived_at is null
        and status = 'done';
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists client_task_status_sync_productivity on public.client_project_tasks;
create trigger client_task_status_sync_productivity
  after update of status on public.client_project_tasks
  for each row execute function public.sync_productivity_status_from_client_task();

-- Même règle pour les tâches Projets internes, pour rester cohérent avec le
-- mécanisme déjà en place (titre/archivage) sur ce type de source.
create or replace function public.sync_productivity_status_from_internal_task()
returns trigger as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'done' then
      update public.productivity_tasks
      set status = 'done', completed_at = coalesce(completed_at, now())
      where linked_entity_type = 'internal_task'
        and linked_entity_id = new.id
        and archived_at is null
        and status not in ('in_progress', 'paused', 'done');
    elsif old.status = 'done' then
      update public.productivity_tasks
      set status = 'todo', completed_at = null
      where linked_entity_type = 'internal_task'
        and linked_entity_id = new.id
        and archived_at is null
        and status = 'done';
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists internal_task_status_sync_productivity on public.internal_tasks;
create trigger internal_task_status_sync_productivity
  after update of status on public.internal_tasks
  for each row execute function public.sync_productivity_status_from_internal_task();

commit;
