-- ============================================================
-- 0042_crm_status_transferred.sql
-- transfer_deal_to_sales() posait crm_status='won' sur l'affaire CRM au
-- moment du transfert vers Vente — contraire à la règle métier : une
-- Affaire CRM ne doit jamais avoir de statut "gagné" (un transfert n'est
-- pas un gain). C'était masqué en aval par des filtres applicatifs
-- (crm_status !== 'won') plutôt que corrigé à la source.
--
-- Ce script :
-- 1. Ajoute 'transferred' aux valeurs autorisées de crm_status.
-- 2. Migre les lignes existantes issues d'un transfert (crm_status='won'
--    ET current_phase='sales', jamais 'closed') vers 'transferred' — les
--    affaires réellement closes en 'won' côté CRM historique (import
--    Pipedrive, current_phase='closed') restent inchangées.
-- 3. Recrée transfer_deal_to_sales() pour poser 'transferred' au lieu de
--    'won' à l'avenir.
-- ============================================================

alter table public.deals drop constraint if exists deals_crm_status_check;
alter table public.deals add constraint deals_crm_status_check
  check (crm_status in ('open', 'won', 'lost', 'transferred'));

update public.deals
set crm_status = 'transferred'
where crm_status = 'won' and current_phase = 'sales';

create or replace function public.transfer_deal_to_sales(
  p_deal_id uuid,
  p_workspace_id uuid,
  p_actor_id uuid
) returns jsonb
language plpgsql
as $$
declare
  v_deal record;
  v_entry_stage record;
  v_from_stage_id uuid;
  v_from_pipeline_id uuid;
  v_next_position double precision;
begin
  select * into v_deal
  from public.deals
  where id = p_deal_id and workspace_id = p_workspace_id
  for update;

  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;

  if v_deal.current_phase = 'sales' or v_deal.sales_pipeline_id is not null then
    return jsonb_build_object(
      'already_transferred', true,
      'salesPipelineId', v_deal.sales_pipeline_id,
      'salesStageId', v_deal.sales_stage_id
    );
  end if;

  select ps.* into v_entry_stage
  from public.pipeline_stages ps
  join public.pipelines p on p.id = ps.pipeline_id
  where p.workspace_id = p_workspace_id and p.is_locked and ps.entry_stage
  limit 1;

  if not found then
    return jsonb_build_object('error', 'no_entry_stage');
  end if;

  v_from_stage_id := v_deal.stage_id;
  select pipeline_id into v_from_pipeline_id from public.pipeline_stages where id = v_from_stage_id;

  select coalesce(max(position), -1) + 1 into v_next_position
  from public.deals where stage_id = v_entry_stage.id;

  update public.deals set
    crm_status = 'transferred',
    crm_closed_at = now(),
    crm_closed_by_user_id = p_actor_id,
    crm_last_stage_id = v_from_stage_id,
    crm_pipeline_id = coalesce(crm_pipeline_id, v_from_pipeline_id),
    crm_stage_id = coalesce(crm_stage_id, v_from_stage_id),
    sales_pipeline_id = v_entry_stage.pipeline_id,
    sales_stage_id = v_entry_stage.id,
    sales_status = 'open',
    current_phase = 'sales',
    stage_id = v_entry_stage.id,
    position = v_next_position,
    updated_at = now()
  where id = p_deal_id;

  insert into public.deal_stage_transitions (
    deal_id, from_stage_id, to_stage_id, from_pipeline_id, to_pipeline_id,
    actor_id, included_in_stats, workspace_id
  ) values (
    p_deal_id, v_from_stage_id, v_entry_stage.id, v_from_pipeline_id, v_entry_stage.pipeline_id,
    p_actor_id, true, p_workspace_id
  );

  insert into public.activities (entity_type, entity_id, actor_id, type, payload)
  values (
    'deal', p_deal_id, p_actor_id, 'crm_deal_transferred_to_sales',
    jsonb_build_object('fromStageId', v_from_stage_id, 'toStageId', v_entry_stage.id)
  );

  return jsonb_build_object(
    'success', true,
    'salesPipelineId', v_entry_stage.pipeline_id,
    'salesStageId', v_entry_stage.id
  );
end;
$$;
