-- ============================================================
-- 0008_admin_subscriptions.sql
-- Module ADMIN — abonnements récurrents, historique de montant, échéances de
-- paiement, paiements. Outil de pilotage commercial/financier interne, PAS un
-- logiciel de comptabilité certifié. Saisie manuelle pour cette première version.
-- Pas de workspace_id ici : la multi-tenance est un chantier séparé ultérieur.
-- À exécuter dans le SQL Editor du dashboard Supabase, APRÈS 0001-0007.
-- ============================================================

-- ---------- abonnements ----------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid not null references public.prospects(id) on delete restrict,
  deal_id uuid references public.deals(id) on delete set null,
  proposal_id uuid, -- réservé pour le futur module Propositions (pas de FK : table absente)
  quote_id uuid,    -- réservé pour le futur module Devis (pas de FK : table absente)
  name text not null,
  description text,
  start_date date not null,
  end_date date,
  commitment_months smallint,
  frequency text not null check (frequency in ('monthly', 'quarterly', 'biannual', 'annual', 'custom')),
  custom_interval_months smallint,
  amount numeric not null check (amount >= 0),
  currency text not null default 'EUR',
  status text not null default 'draft' check (status in (
    'draft', 'upcoming', 'active', 'paused', 'late', 'notice', 'completed', 'terminated', 'cancelled'
  )),
  renewal_mode text not null default 'manual' check (renewal_mode in ('auto', 'manual', 'none')),
  owner_id uuid references public.profiles(id) on delete set null,
  next_due_date date,
  notice_date date,
  pause_keeps_mrr boolean not null default true,
  notes text,
  is_archived boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint chk_custom_interval check (
    frequency <> 'custom' or custom_interval_months is not null
  )
);

create index idx_subscriptions_prospect on public.subscriptions(prospect_id);
create index idx_subscriptions_deal on public.subscriptions(deal_id);
create index idx_subscriptions_status on public.subscriptions(status);
create index idx_subscriptions_owner on public.subscriptions(owner_id);

alter table public.subscriptions enable row level security;
create policy "subscriptions_all_authenticated" on public.subscriptions
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- ---------- historique des changements de montant ----------
-- Ne jamais écraser silencieusement un montant : chaque changement est daté et
-- justifié, pour permettre un calcul de MRR historique fiable (section 6/8).
create table public.subscription_amount_history (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  old_amount numeric not null,
  new_amount numeric not null,
  effective_date date not null,
  reason text,
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index idx_amount_history_subscription
  on public.subscription_amount_history(subscription_id, effective_date);

alter table public.subscription_amount_history enable row level security;
create policy "subscription_amount_history_all_authenticated" on public.subscription_amount_history
  for all to authenticated using (true) with check (true);

-- ---------- échéances de paiement ----------
create table public.installments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid references public.subscriptions(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete set null,
  prospect_id uuid not null references public.prospects(id) on delete restrict,
  amount_due numeric not null check (amount_due >= 0),
  amount_paid numeric not null default 0,
  currency text not null default 'EUR',
  due_date date not null,
  status text not null default 'upcoming' check (status in (
    'upcoming', 'due_today', 'partially_paid', 'paid', 'late', 'cancelled', 'disputed'
  )),
  installment_type text not null default 'monthly' check (installment_type in (
    'deposit', 'monthly', 'interim', 'balance', 'renewal', 'one_off', 'adjustment'
  )),
  installment_number smallint not null default 1,
  installment_count smallint not null default 1,
  last_payment_date date,
  notes text,
  cancelled_at timestamptz,
  cancelled_reason text,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_installments_subscription on public.installments(subscription_id);
create index idx_installments_deal on public.installments(deal_id);
create index idx_installments_prospect on public.installments(prospect_id);
create index idx_installments_due_date on public.installments(due_date);
create index idx_installments_status on public.installments(status);

alter table public.installments enable row level security;
create policy "installments_all_authenticated" on public.installments
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.installments
  for each row execute function public.set_updated_at();

-- ---------- paiements ----------
-- Chaque paiement reçu est conservé séparément (jamais fusionné dans une seule
-- colonne "montant payé") pour permettre les paiements partiels multiples,
-- l'annulation tracée, et un historique financier fiable (sections 15/16/29).
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  installment_id uuid references public.installments(id) on delete set null,
  prospect_id uuid not null references public.prospects(id) on delete restrict,
  amount numeric not null check (amount > 0),
  currency text not null default 'EUR',
  received_at date not null,
  method text not null default 'transfer' check (method in (
    'transfer', 'card', 'direct_debit', 'check', 'cash', 'offset', 'other'
  )),
  reference text,
  comment text,
  attachment_url text,
  is_cancelled boolean not null default false,
  cancelled_reason text,
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id) on delete set null,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_payments_installment on public.payments(installment_id);
create index idx_payments_prospect on public.payments(prospect_id);
create index idx_payments_received_at on public.payments(received_at);

alter table public.payments enable row level security;
create policy "payments_all_authenticated" on public.payments
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.payments
  for each row execute function public.set_updated_at();
