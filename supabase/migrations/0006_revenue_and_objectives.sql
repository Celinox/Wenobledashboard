-- ============================================================
-- 0006_revenue_and_objectives.sql
-- Wenoble Outils — archivage (affaires/prospects), revenu ponctuel vs
-- récurrent sur les affaires, objectifs de chiffre d'affaires.
-- À exécuter dans le SQL Editor du dashboard Supabase, APRÈS 0001-0005.
-- ============================================================

-- ---------- archivage (action secondaire, distincte de la suppression) ----------
alter table public.deals
  add column if not exists is_archived boolean not null default false;
alter table public.prospects
  add column if not exists is_archived boolean not null default false;

-- ---------- revenu ponctuel ("one-shot") vs récurrent ----------
alter table public.deals
  add column if not exists revenue_type text not null default 'one_shot'
    check (revenue_type in ('one_shot', 'recurring')),
  add column if not exists recurring_amount numeric,
  add column if not exists recurring_frequency text
    check (recurring_frequency in ('monthly', 'annual')),
  add column if not exists recurring_start_date date,
  add column if not exists recurring_status text default 'active'
    check (recurring_status in ('active', 'inactive'));

create index if not exists idx_deals_is_archived on public.deals(is_archived);
create index if not exists idx_deals_revenue_type on public.deals(revenue_type);

-- ---------- objectifs de chiffre d'affaires ----------
-- Un objectif global pour Wenoble (pas encore de ventilation par équipe/commercial).
create table if not exists public.revenue_objectives (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  amount numeric not null,
  period_type text not null check (period_type in ('monthly', 'quarterly', 'annual', 'custom')),
  period_start date not null,
  period_end date not null,
  revenue_type text not null default 'total'
    check (revenue_type in ('one_shot', 'recurring_annual', 'recurring_monthly', 'total')),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.revenue_objectives enable row level security;
create policy "revenue_objectives_all_authenticated" on public.revenue_objectives
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.revenue_objectives
  for each row execute function public.set_updated_at();
