-- ============================================================
-- 0030_finance_foundations.sql
-- Module FINANCE — PHASE 1 (Fondations) uniquement : catégories, comptes
-- bancaires, transactions (synchronisées depuis Qonto ou saisies), charges.
-- Les encaissements/rapprochements/prévisionnel/investissements sont des
-- phases suivantes (voir compte rendu) — ne pas les anticiper ici.
--
-- Ce module est un outil de PILOTAGE, pas de comptabilité officielle : chaque
-- ligne porte sa provenance (source) et son niveau de fiabilité (reliability),
-- jamais présentés comme une vérité comptable certifiée.
-- ============================================================

-- ---------- catégories financières ----------
-- Chaque catégorie déclare explicitement son traitement EBITDA : jamais une
-- transaction n'est incluse/exclue de l'EBITDA sans réglage explicite de sa
-- catégorie (cf. contre-indication "ne pas décider arbitrairement").
create table if not exists public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  parent_id uuid references public.finance_categories(id) on delete set null,
  category_type text not null check (category_type in ('revenue', 'expense')),
  ebitda_treatment text not null default 'to_review' check (ebitda_treatment in ('included', 'excluded', 'to_review')),
  is_fixed_cost boolean not null default false,
  is_investment boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.finance_categories enable row level security;
create policy "finance_categories_all_authenticated" on public.finance_categories
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.finance_categories
  for each row execute function public.set_updated_at();

-- ---------- comptes bancaires (Qonto ou saisis) ----------
create table if not exists public.finance_bank_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  workspace_integration_id uuid references public.workspace_integrations(id) on delete set null,
  name text not null,
  iban_last4 text,
  currency text not null default 'EUR',
  external_account_id text,
  current_balance numeric,
  balance_synced_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (workspace_id, external_account_id)
);

alter table public.finance_bank_accounts enable row level security;
create policy "finance_bank_accounts_all_authenticated" on public.finance_bank_accounts
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.finance_bank_accounts
  for each row execute function public.set_updated_at();

-- ---------- transactions (Qonto ou saisie manuelle) ----------
create table if not exists public.finance_transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  bank_account_id uuid references public.finance_bank_accounts(id) on delete set null,
  source text not null default 'manual' check (source in ('qonto', 'manual', 'import')),
  external_transaction_id text,
  direction text not null check (direction in ('credit', 'debit')),
  amount numeric not null check (amount >= 0),
  currency text not null default 'EUR',
  occurred_at date not null,
  settled_at date,
  counterparty_name text,
  label text,
  category_id uuid references public.finance_categories(id) on delete set null,
  vat_amount numeric,
  attachment_status text not null default 'missing' check (attachment_status in ('missing', 'present', 'illegible', 'incomplete', 'not_applicable')),
  reconciliation_status text not null default 'unmatched' check (reconciliation_status in ('unmatched', 'suggested', 'matched', 'excluded')),
  is_verified boolean not null default false,
  excluded_from_kpi_reason text,
  project_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (workspace_id, source, external_transaction_id)
);

create index idx_finance_transactions_workspace on public.finance_transactions(workspace_id, occurred_at desc);
create index idx_finance_transactions_category on public.finance_transactions(category_id);

alter table public.finance_transactions enable row level security;
create policy "finance_transactions_all_authenticated" on public.finance_transactions
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.finance_transactions
  for each row execute function public.set_updated_at();

-- ---------- pièces jointes / justificatifs sur une transaction ----------
create table if not exists public.finance_transaction_attachments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  transaction_id uuid not null references public.finance_transactions(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  uploaded_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.finance_transaction_attachments enable row level security;
create policy "finance_transaction_attachments_all_authenticated" on public.finance_transaction_attachments
  for all to authenticated using (true) with check (true);

-- ---------- charges (peuvent être liées ou non à une transaction bancaire) ----------
create table if not exists public.finance_expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  transaction_id uuid references public.finance_transactions(id) on delete set null,
  category_id uuid references public.finance_categories(id) on delete set null,
  supplier_name text,
  project_id uuid,
  amount_excluding_tax numeric not null,
  vat_amount numeric not null default 0,
  amount_including_tax numeric not null,
  currency text not null default 'EUR',
  invoice_date date,
  due_date date,
  payment_date date,
  recurrence_type text not null default 'none' check (recurrence_type in ('none', 'monthly', 'quarterly', 'yearly')),
  status text not null default 'pending' check (status in ('pending', 'paid', 'overdue', 'cancelled')),
  created_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_finance_expenses_workspace on public.finance_expenses(workspace_id, invoice_date desc);

alter table public.finance_expenses enable row level security;
create policy "finance_expenses_all_authenticated" on public.finance_expenses
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.finance_expenses
  for each row execute function public.set_updated_at();

-- ============================================================
-- Catégories de départ — traitement EBITDA à vérifier par défaut (jamais
-- décidé automatiquement), l'équipe finance les ajuste depuis Paramètres financiers.
-- ============================================================
-- Rien inséré ici : les catégories sont propres à chaque workspace et créées
-- depuis l'UI (pas de catalogue global comme pour integration_providers).

-- Un adaptateur Qonto réel existe désormais (src/lib/qonto/) : reflète-le
-- dans le catalogue, comme pour tout autre fournisseur (cf. règle "is_available
-- reflète uniquement l'existence d'un adaptateur réel").
update public.integration_providers set is_available = true where slug = 'qonto';

-- Une seule connexion par (workspace, fournisseur) — nécessaire pour l'upsert
-- de storeQontoTokens() ; absente de la migration 0012 d'origine.
create unique index if not exists idx_workspace_integrations_workspace_provider on public.workspace_integrations(workspace_id, provider_id);
