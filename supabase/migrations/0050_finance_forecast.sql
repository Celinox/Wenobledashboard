-- ============================================================
-- 0050_finance_forecast.sql
-- Finance — Phase B5 du chantier cockpit : hypothèses prévisionnelles
-- éditables par l'utilisateur (jamais inventées par le système). Les
-- charges fixes/variables prévues viennent de finance_classification_rules
-- et de la détection de récurrence (calculées à la volée, pas stockées ici).
-- ============================================================

create table public.finance_forecast_assumptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,

  expected_monthly_recurring_revenue numeric not null default 0,
  expected_one_shot_revenue_next_month numeric not null default 0,
  growth_rate_pct numeric not null default 0, -- taux de croissance annuel appliqué au CA récurrent

  updated_by_user_id uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),

  unique (workspace_id)
);

alter table public.finance_forecast_assumptions enable row level security;
create policy "finance_forecast_assumptions_all_authenticated" on public.finance_forecast_assumptions
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.finance_forecast_assumptions
  for each row execute function public.set_updated_at();
