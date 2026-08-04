-- ============================================================
-- 0029_productivity_project_links.sql
-- Liaison "Commencer la tâche" : une tâche projet (interne ou client) peut
-- avoir au plus une entrée Productivity par utilisateur, via les colonnes
-- linked_entity_type/linked_entity_id déjà présentes (0025). La tâche projet
-- reste la source de vérité (titre, archivage) ; Productivity ne duplique
-- jamais — la synchronisation est limitée et explicite (cf. prompt).
-- ============================================================

-- ============================================================
-- A. Anti-doublon : au plus une entrée Productivity par utilisateur et par tâche source
-- ============================================================
create unique index if not exists productivity_tasks_one_link_per_owner_idx
  on public.productivity_tasks(owner_user_id, linked_entity_type, linked_entity_id)
  where linked_entity_id is not null;

-- ============================================================
-- B. Synchronisation limitée depuis les tâches internes
-- ============================================================
create or replace function public.sync_productivity_from_internal_task()
returns trigger as $$
begin
  if new.title is distinct from old.title then
    update public.productivity_tasks
    set title = new.title
    where linked_entity_type = 'internal_task' and linked_entity_id = new.id;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists internal_task_sync_productivity on public.internal_tasks;
create trigger internal_task_sync_productivity
  after update of title on public.internal_tasks
  for each row execute function public.sync_productivity_from_internal_task();

create or replace function public.archive_productivity_from_internal_task()
returns trigger as $$
begin
  update public.productivity_tasks
  set archived_at = now()
  where linked_entity_type = 'internal_task' and linked_entity_id = old.id and archived_at is null;
  return old;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists internal_task_archive_productivity on public.internal_tasks;
create trigger internal_task_archive_productivity
  after delete on public.internal_tasks
  for each row execute function public.archive_productivity_from_internal_task();

-- ============================================================
-- C. Synchronisation limitée depuis les tâches projets clients
-- ============================================================
create or replace function public.sync_productivity_from_client_task()
returns trigger as $$
begin
  if new.title is distinct from old.title then
    update public.productivity_tasks
    set title = new.title
    where linked_entity_type = 'client_project_task' and linked_entity_id = new.id;
  end if;
  if new.archived_at is not null and old.archived_at is null then
    update public.productivity_tasks
    set archived_at = now()
    where linked_entity_type = 'client_project_task' and linked_entity_id = new.id and archived_at is null;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists client_task_sync_productivity on public.client_project_tasks;
create trigger client_task_sync_productivity
  after update of title, archived_at on public.client_project_tasks
  for each row execute function public.sync_productivity_from_client_task();

create or replace function public.archive_productivity_from_client_task()
returns trigger as $$
begin
  update public.productivity_tasks
  set archived_at = now()
  where linked_entity_type = 'client_project_task' and linked_entity_id = old.id and archived_at is null;
  return old;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists client_task_archive_productivity on public.client_project_tasks;
create trigger client_task_archive_productivity
  after delete on public.client_project_tasks
  for each row execute function public.archive_productivity_from_client_task();
