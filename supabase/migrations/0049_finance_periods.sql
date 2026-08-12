-- ============================================================
-- 0049_finance_periods.sql
-- Finance — Phase B (V3) du chantier cockpit : sélecteur de période global,
-- clôture mensuelle avec snapshot figé, réouverture tracée.
--
-- finance_periods : un mois d'un workspace peut être open / to_validate /
-- validated / reopened. sync_status et data_quality_score sont posés ici
-- mais réellement calculés en B2 (mis à jour après chaque synchro Qonto).
--
-- finance_period_snapshots : figures gelées au moment de la validation —
-- jamais recalculées après coup, c'est la définition même d'un mois clôturé
-- (protège contre une transaction tardive qui changerait silencieusement un
-- chiffre déjà communiqué/validé).
--
-- finance_period_audit : traçabilité qui/quand/pourquoi pour toute action
-- sensible sur une période (validation, réouverture) — réutilisable pour
-- d'autres actions sensibles futures du module Finance.
-- ============================================================

create table public.finance_periods (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  month date not null, -- toujours le 1er du mois

  status text not null default 'open' check (status in ('open', 'to_validate', 'validated', 'reopened')),
  validated_at timestamptz,
  validated_by_user_id uuid references public.profiles(id) on delete set null,
  reopened_at timestamptz,
  reopened_by_user_id uuid references public.profiles(id) on delete set null,
  reopen_reason text,

  -- Renseignés réellement en Phase B2 (après chaque synchro Qonto) ; posés
  -- ici pour éviter une migration séparée pour deux colonnes qui vivent
  -- ensemble avec finance_periods.
  sync_status text not null default 'partial' check (sync_status in ('partial', 'syncing', 'complete', 'error')),
  first_transaction_fetched_at timestamptz,
  last_transaction_fetched_at timestamptz,
  data_quality_score integer check (data_quality_score between 0 and 100),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (workspace_id, month)
);
create index idx_finance_periods_workspace on public.finance_periods(workspace_id, month desc);

alter table public.finance_periods enable row level security;
create policy "finance_periods_all_authenticated" on public.finance_periods
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.finance_periods
  for each row execute function public.set_updated_at();

-- ---------- snapshot figé à la validation ----------
create table public.finance_period_snapshots (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.finance_periods(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,

  revenue numeric not null,
  expenses numeric not null,
  fixed_expenses numeric not null,
  variable_expenses numeric not null,
  ebitda numeric not null,
  transaction_count integer not null,

  computed_at timestamptz not null default now()
);
create index idx_finance_period_snapshots_period on public.finance_period_snapshots(period_id);

alter table public.finance_period_snapshots enable row level security;
create policy "finance_period_snapshots_all_authenticated" on public.finance_period_snapshots
  for all to authenticated using (true) with check (true);

-- ---------- audit des actions sensibles sur une période ----------
create table public.finance_period_audit (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.finance_periods(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,

  action text not null check (action in ('validated', 'reopened')),
  reason text,
  performed_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index idx_finance_period_audit_period on public.finance_period_audit(period_id);

alter table public.finance_period_audit enable row level security;
create policy "finance_period_audit_all_authenticated" on public.finance_period_audit
  for all to authenticated using (true) with check (true);
