-- ============================================================
-- 0047_finance_classification.sql
-- Finance — Phase 1 du chantier cockpit : type de charge par transaction,
-- moteur de règles/apprentissage, historique de classification.
--
-- Deux niveaux de confiance distincts, jamais confondus :
-- - une RÈGLE explicite (créée par une validation humaine précédente) est
--   appliquée directement aux champs réels (category_id/charge_type) ;
-- - une SUGGESTION (simple récurrence détectée sur l'historique du même
--   fournisseur, sans règle explicite) reste dans suggested_* tant qu'un
--   humain ne l'a pas validée — jamais une décision automatique silencieuse.
-- ============================================================

alter table public.finance_transactions
  add column if not exists charge_type text
    check (charge_type in ('fixed', 'variable', 'exceptional', 'investment', 'to_determine'))
    default 'to_determine',
  add column if not exists needs_review boolean not null default true,
  add column if not exists suggested_category_id uuid references public.finance_categories(id) on delete set null,
  add column if not exists suggested_charge_type text
    check (suggested_charge_type in ('fixed', 'variable', 'exceptional', 'investment')),
  add column if not exists suggested_confidence numeric,
  add column if not exists classification_source text
    check (classification_source in ('manual', 'rule', 'none'))
    default 'none';

create index if not exists idx_finance_transactions_needs_review
  on public.finance_transactions(workspace_id, needs_review) where needs_review;

-- ---------- règles de classification (apprentissage) ----------
create table public.finance_classification_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  match_field text not null default 'counterparty_name' check (match_field in ('counterparty_name', 'label')),
  match_value text not null,
  category_id uuid references public.finance_categories(id) on delete set null,
  charge_type text check (charge_type in ('fixed', 'variable', 'exceptional', 'investment')),
  times_applied integer not null default 0,
  last_applied_at timestamptz,
  created_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (workspace_id, match_field, match_value)
);
create index idx_finance_classification_rules_workspace on public.finance_classification_rules(workspace_id);

alter table public.finance_classification_rules enable row level security;
create policy "finance_classification_rules_all_authenticated" on public.finance_classification_rules
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.finance_classification_rules
  for each row execute function public.set_updated_at();

-- ---------- historique des changements de classification ----------
create table public.finance_classification_history (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.finance_transactions(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  old_category_id uuid references public.finance_categories(id) on delete set null,
  new_category_id uuid references public.finance_categories(id) on delete set null,
  old_charge_type text,
  new_charge_type text,
  source text not null check (source in ('manual', 'rule')),
  changed_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index idx_finance_classification_history_transaction on public.finance_classification_history(transaction_id);

alter table public.finance_classification_history enable row level security;
create policy "finance_classification_history_all_authenticated" on public.finance_classification_history
  for all to authenticated using (true) with check (true);
