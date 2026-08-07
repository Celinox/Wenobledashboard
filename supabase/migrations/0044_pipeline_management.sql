-- ============================================================
-- 0044_pipeline_management.sql
-- Gestion réelle des pipelines CRM : archivage, pipeline par défaut,
-- type métier des étapes (normal/sales_entry/lost) au lieu de la
-- correspondance de nom fragile, journal d'audit dédié, suppression
-- atomique d'étape avec réassignation, permissions granulaires, et
-- index de performance pour le Kanban.
-- ============================================================

-- ---------- pipelines ----------
alter table public.pipelines
  add column if not exists is_default boolean not null default false,
  add column if not exists is_archived boolean not null default false,
  add column if not exists archived_at timestamptz;

-- un seul pipeline par défaut par workspace
create unique index if not exists idx_pipelines_one_default_per_workspace
  on public.pipelines (workspace_id) where is_default and not is_locked;

-- backfill : le pipeline non verrouillé le plus ancien de chaque workspace
-- devient le défaut, si aucun ne l'est déjà (le Pipeline Vente verrouillé
-- n'est jamais candidat au statut "par défaut" des affaires CRM).
with candidates as (
  select distinct on (workspace_id) id, workspace_id
  from public.pipelines
  where not is_locked
  order by workspace_id, position asc, created_at asc
)
update public.pipelines p
set is_default = true
from candidates c
where p.id = c.id
  and not exists (
    select 1 from public.pipelines p2
    where p2.workspace_id = c.workspace_id and p2.is_default
  );

-- ---------- pipeline_stages ----------
alter table public.pipeline_stages
  add column if not exists stage_type text not null default 'normal'
    check (stage_type in ('normal', 'sales_entry', 'lost')),
  add column if not exists color text,
  add column if not exists is_archived boolean not null default false;

-- une seule étape "sales_entry" active par pipeline
create unique index if not exists idx_pipeline_stages_one_sales_entry_per_pipeline
  on public.pipeline_stages (pipeline_id) where stage_type = 'sales_entry' and not is_archived;

-- ---------- journal d'audit pipelines/étapes ----------
create table if not exists public.crm_pipeline_audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  resource_type text not null check (resource_type in ('pipeline', 'stage')),
  resource_id uuid,
  old_value jsonb,
  new_value jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_crm_pipeline_audit_logs_workspace
  on public.crm_pipeline_audit_logs(workspace_id, created_at desc);

alter table public.crm_pipeline_audit_logs enable row level security;
drop policy if exists "crm_pipeline_audit_logs_all_authenticated" on public.crm_pipeline_audit_logs;
create policy "crm_pipeline_audit_logs_all_authenticated" on public.crm_pipeline_audit_logs
  for all to authenticated using (true) with check (true);

-- ---------- index de performance (chargement du Kanban) ----------
create index if not exists idx_deals_workspace_pipeline_stage
  on public.deals(workspace_id, crm_pipeline_id, stage_id);
create index if not exists idx_deals_workspace_owner_phase
  on public.deals(workspace_id, owner_id, current_phase);
create index if not exists idx_deals_stage_position
  on public.deals(stage_id, position);

-- ---------- suppression atomique d'une étape avec réassignation ----------
create or replace function public.delete_stage_with_reassignment(
  p_stage_id uuid,
  p_workspace_id uuid,
  p_target_stage_id uuid
) returns jsonb
language plpgsql
as $$
declare
  v_stage record;
  v_moved_count int;
begin
  select * into v_stage
  from public.pipeline_stages
  where id = p_stage_id and workspace_id = p_workspace_id
  for update;

  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;

  if v_stage.is_locked then
    return jsonb_build_object('error', 'locked');
  end if;

  select count(*) into v_moved_count from public.deals where stage_id = p_stage_id;

  if v_moved_count > 0 then
    if p_target_stage_id is null then
      return jsonb_build_object('error', 'target_required', 'dealCount', v_moved_count);
    end if;

    if not exists (
      select 1 from public.pipeline_stages
      where id = p_target_stage_id and workspace_id = p_workspace_id and pipeline_id = v_stage.pipeline_id
    ) then
      return jsonb_build_object('error', 'invalid_target');
    end if;

    update public.deals
    set stage_id = p_target_stage_id,
        position = coalesce((select max(position) + 1 from public.deals where stage_id = p_target_stage_id), 0),
        updated_at = now()
    where stage_id = p_stage_id;
  end if;

  delete from public.pipeline_stages where id = p_stage_id;

  return jsonb_build_object('success', true, 'movedDeals', v_moved_count);
end;
$$;

-- ---------- permissions granulaires ----------
insert into public.permissions (key, module, action, scope_type, description, is_sensitive) values
  ('crm.pipeline.create', 'crm', 'pipeline_create', 'workspace', 'Créer un pipeline', false),
  ('crm.pipeline.reorder', 'crm', 'pipeline_reorder', 'workspace', 'Réordonner les pipelines', false),
  ('crm.pipeline.archive', 'crm', 'pipeline_archive', 'workspace', 'Archiver / restaurer un pipeline', false),
  ('crm.pipeline.delete', 'crm', 'pipeline_delete', 'workspace', 'Supprimer un pipeline', true),
  ('crm.stage.create', 'crm', 'stage_create', 'workspace', 'Créer une étape', false),
  ('crm.stage.update', 'crm', 'stage_update', 'workspace', 'Modifier une étape', false),
  ('crm.stage.reorder', 'crm', 'stage_reorder', 'workspace', 'Réordonner les étapes', false),
  ('crm.stage.archive', 'crm', 'stage_archive', 'workspace', 'Archiver une étape', false),
  ('crm.stage.delete', 'crm', 'stage_delete', 'workspace', 'Supprimer une étape', true)
on conflict (key) do nothing;

-- tout rôle possédant déjà crm.pipeline.manage reçoit automatiquement les
-- nouvelles clés granulaires (compatibilité ascendante, y compris pour les
-- rôles personnalisés par workspace).
insert into public.workspace_role_permissions (workspace_id, role_id, permission_id, scope)
select wrp.workspace_id, wrp.role_id, p.id, coalesce(p.scope_type, 'workspace')
from public.workspace_role_permissions wrp
join public.permissions manage_perm on manage_perm.id = wrp.permission_id and manage_perm.key = 'crm.pipeline.manage'
cross join public.permissions p
where p.key in (
  'crm.pipeline.create', 'crm.pipeline.reorder', 'crm.pipeline.archive', 'crm.pipeline.delete',
  'crm.stage.create', 'crm.stage.update', 'crm.stage.reorder', 'crm.stage.archive', 'crm.stage.delete'
)
on conflict (role_id, permission_id) do nothing;
