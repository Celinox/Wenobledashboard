-- ============================================================
-- 0036_crm_sales_phase_transfer.sql
-- Historique de clôture CRM/Vente + transfert automatique et atomique
-- d'une affaire CRM gagnée vers le Pipeline Vente en étape R1.
-- Une affaire reste un seul objet métier (deals.id inchangé) : le
-- transfert ne fait que déplacer stage_id/pipeline et enrichir les
-- colonnes crm_*/sales_*/current_phase ci-dessous — jamais d'insert.
-- ============================================================

-- ---------- identifiant stable d'étape (remplace la comparaison de texte
-- fragile name === "R1" utilisée jusqu'ici dans src/lib/sales/*) ----------
alter table public.pipeline_stages
  add column if not exists key text,
  add column if not exists entry_stage boolean not null default false;

update public.pipeline_stages set key = 'r1' where is_locked and name = 'R1' and key is null;
update public.pipeline_stages set key = 'r2' where is_locked and name = 'R2' and key is null;
update public.pipeline_stages set key = 'r3' where is_locked and name = 'R3' and key is null;
update public.pipeline_stages set key = 'awaiting_response' where is_locked and name = 'En attente de réponse' and key is null;
update public.pipeline_stages set key = 'won' where is_locked and name = 'Gagné' and key is null;
update public.pipeline_stages set key = 'lost' where is_locked and name = 'Perdu' and key is null;

update public.pipeline_stages set entry_stage = true where key = 'r1' and not entry_stage;

-- une seule étape d'entrée par pipeline
create unique index if not exists idx_pipeline_stages_one_entry_per_pipeline
  on public.pipeline_stages (pipeline_id) where entry_stage;

-- ---------- modèle de phase de l'affaire (additif, ne remplace pas
-- deals.status/stage_id qui continuent de piloter l'affichage Kanban) ----------
alter table public.deals
  add column if not exists current_phase text not null default 'crm'
    check (current_phase in ('crm', 'sales', 'closed')),
  add column if not exists crm_pipeline_id uuid references public.pipelines(id) on delete set null,
  add column if not exists crm_stage_id uuid references public.pipeline_stages(id) on delete set null,
  add column if not exists crm_status text not null default 'open'
    check (crm_status in ('open', 'won', 'lost')),
  add column if not exists crm_closed_at timestamptz,
  add column if not exists crm_closed_by_user_id uuid references public.profiles(id) on delete set null,
  add column if not exists crm_loss_reason text
    check (crm_loss_reason in (
      'budget_insufficient', 'priority_postponed', 'no_response', 'competition',
      'offer_not_suited', 'timeline_too_long', 'internal_decision', 'duplicate', 'other'
    )),
  add column if not exists crm_loss_comment text,
  add column if not exists crm_competitor text,
  add column if not exists crm_reopen_at date,
  add column if not exists crm_last_stage_id uuid references public.pipeline_stages(id) on delete set null,
  add column if not exists sales_pipeline_id uuid references public.pipelines(id) on delete set null,
  add column if not exists sales_stage_id uuid references public.pipeline_stages(id) on delete set null,
  add column if not exists sales_status text not null default 'open'
    check (sales_status in ('open', 'won', 'lost')),
  add column if not exists sales_closed_at timestamptz,
  add column if not exists sales_closed_by_user_id uuid references public.profiles(id) on delete set null,
  add column if not exists sales_closure_comment text,
  add column if not exists sales_last_stage_id uuid references public.pipeline_stages(id) on delete set null;

-- ---------- rattrapage des affaires existantes (dérivé de stage_id/status,
-- best-effort : impossible de reconstituer un pipeline CRM déjà quitté) ----------
update public.deals d
set current_phase = case when p.is_locked then 'sales' else 'crm' end
from public.pipeline_stages s
join public.pipelines p on p.id = s.pipeline_id
where d.stage_id = s.id;

update public.deals d
set crm_pipeline_id = s.pipeline_id,
    crm_stage_id = s.id,
    crm_status = d.status,
    crm_last_stage_id = case when d.status = 'lost' then s.id end,
    crm_closed_at = case when d.status = 'lost' then d.lost_at end,
    crm_loss_reason = case when d.status = 'lost' then d.loss_reason end,
    crm_loss_comment = case when d.status = 'lost' then d.loss_comment end
from public.pipeline_stages s
join public.pipelines p on p.id = s.pipeline_id
where d.stage_id = s.id and not p.is_locked;

update public.deals d
set sales_pipeline_id = s.pipeline_id,
    sales_stage_id = s.id,
    sales_status = d.status,
    sales_last_stage_id = case when d.status in ('won', 'lost') then s.id end,
    sales_closed_at = case when d.status = 'won' then d.won_at when d.status = 'lost' then d.lost_at end,
    sales_closure_comment = case when d.status = 'lost' then d.loss_comment end
from public.pipeline_stages s
join public.pipelines p on p.id = s.pipeline_id
where d.stage_id = s.id and p.is_locked;

-- ============================================================
-- Transaction serveur unique : clôture CRM gagnée -> transfert Vente R1.
-- Toute la fonction s'exécute dans une seule transaction Postgres (échec
-- d'une étape = rollback complet, aucun succès partiel n'est possible côté
-- appelant). Idempotent : un second appel sur une affaire déjà transférée
-- renvoie already_transferred sans rien recréer ni déplacer à nouveau.
-- ============================================================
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
    crm_status = 'won',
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
