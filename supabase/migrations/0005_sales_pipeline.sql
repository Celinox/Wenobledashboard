-- ============================================================
-- 0005_sales_pipeline.sql
-- Wenoble Outils — Pipeline Vente (R1, R2, R3, En attente de réponse,
-- Gagné, Perdu), verrouillage des pipelines/étapes structurantes,
-- historique précis des transitions avec statut statistique.
-- À exécuter dans le SQL Editor du dashboard Supabase, APRÈS 0001-0004.
-- ============================================================

-- ---------- verrouillage (pipelines/étapes non modifiables par les utilisateurs standards) ----------
alter table public.pipelines
  add column if not exists is_locked boolean not null default false;
alter table public.pipeline_stages
  add column if not exists is_locked boolean not null default false,
  add column if not exists default_probability smallint;

-- ---------- champs additionnels : deals (pertes, signatures) ----------
alter table public.deals
  add column if not exists loss_reason text
    check (loss_reason in (
      'budget_insufficient', 'priority_postponed', 'no_response', 'competition',
      'offer_not_suited', 'timeline_too_long', 'internal_decision', 'duplicate', 'other'
    )),
  add column if not exists loss_comment text,
  add column if not exists won_at timestamptz,
  add column if not exists lost_at timestamptz;

-- ---------- historique précis des transitions d'étape ----------
create table public.deal_stage_transitions (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  from_stage_id uuid references public.pipeline_stages(id) on delete set null,
  to_stage_id uuid not null references public.pipeline_stages(id) on delete cascade,
  from_pipeline_id uuid references public.pipelines(id) on delete set null,
  to_pipeline_id uuid not null references public.pipelines(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  included_in_stats boolean not null default true,
  exclusion_reason text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index idx_transitions_deal on public.deal_stage_transitions(deal_id, occurred_at desc);
create index idx_transitions_to_stage on public.deal_stage_transitions(to_stage_id, occurred_at);

alter table public.deal_stage_transitions enable row level security;
create policy "deal_stage_transitions_all_authenticated" on public.deal_stage_transitions
  for all to authenticated using (true) with check (true);

-- ============================================================
-- Création de la Pipeline Vente (verrouillée, 6 étapes fixes)
-- ============================================================
do $$
declare
  sales_pipeline_id uuid;
  next_pos double precision;
begin
  if exists (select 1 from public.pipelines where name = 'Pipeline Vente') then
    return;
  end if;

  select coalesce(max(position), -1) + 1 into next_pos from public.pipelines;

  insert into public.pipelines (name, position, is_locked)
  values ('Pipeline Vente', next_pos, true)
  returning id into sales_pipeline_id;

  insert into public.pipeline_stages (pipeline_id, name, position, is_locked, default_probability)
  values
    (sales_pipeline_id, 'R1', 0, true, 20),
    (sales_pipeline_id, 'R2', 1, true, 45),
    (sales_pipeline_id, 'R3', 2, true, 65),
    (sales_pipeline_id, 'En attente de réponse', 3, true, 75),
    (sales_pipeline_id, 'Gagné', 4, true, 100),
    (sales_pipeline_id, 'Perdu', 5, true, 0);
end $$;
