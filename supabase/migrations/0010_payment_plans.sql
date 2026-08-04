-- ============================================================
-- 0010_payment_plans.sql
-- Refonte du module Paiements autour de 4 niveaux distincts :
--   Montant total contractuel (payment_plans)
--     -> Acompte (concept propre : deposit_type/deposit_value sur le plan)
--     -> Échéances attendues (payment_installments)
--     -> Paiements réellement reçus (payments), reliés aux échéances via une
--        table d'affectation (payment_allocations) — un paiement peut régler
--        plusieurs échéances, une échéance peut recevoir plusieurs paiements.
--
-- Les anciennes tables `installments` et `payments` (0008) sont renommées en
-- `*_legacy` : aucune donnée n'est supprimée, l'application ne les lit/écrit
-- simplement plus après cette migration. Leur contenu est migré vers le
-- nouveau modèle ci-dessous (idempotent : ne migre rien si déjà fait).
--
-- Les valeurs de synthèse (encaissé, reste à payer, statuts...) ne sont
-- JAMAIS saisies par l'utilisateur : elles sont recalculées par le code
-- applicatif à chaque mutation, à partir des lignes réelles ci-dessous.
--
-- À exécuter dans le SQL Editor du dashboard Supabase, APRÈS 0001-0009.
-- ============================================================

-- ============================================================
-- A. Renommage sûr des anciennes tables (aucune perte de données)
-- ============================================================
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'installments') then
    alter table public.installments rename to installments_legacy;
  end if;
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'payments') then
    alter table public.payments rename to payments_legacy;
  end if;
end $$;

-- ============================================================
-- B. Nouvelles tables
-- ============================================================

-- Le dossier de paiement : "à quoi correspond ce suivi" (montant total,
-- acompte prévu, client, affaire/abonnement lié).
create table if not exists public.payment_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id),
  prospect_id uuid not null references public.prospects(id) on delete restrict,
  deal_id uuid references public.deals(id) on delete set null,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  total_amount numeric not null check (total_amount >= 0),
  currency text not null default 'EUR',
  deposit_type text not null default 'none' check (deposit_type in ('none', 'fixed', 'percent')),
  deposit_value numeric not null default 0,
  owner_id uuid references public.profiles(id) on delete set null,
  notes text,
  is_archived boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.payment_plans enable row level security;
create policy "payment_plans_all_authenticated" on public.payment_plans
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.payment_plans
  for each row execute function public.set_updated_at();

-- Une échéance attendue (dont l'acompte, qui est une échéance comme les
-- autres — type = 'deposit' — mais dont le montant théorique dérive du
-- deposit_type/deposit_value du plan au moment de la génération).
create table if not exists public.payment_installments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id),
  payment_plan_id uuid not null references public.payment_plans(id) on delete cascade,
  type text not null check (type in ('deposit', 'installment', 'balance')),
  sequence_number int not null,
  installment_count int not null,
  due_date date not null,
  expected_amount numeric not null check (expected_amount >= 0),
  -- Champ de confort recalculé par le code applicatif à chaque mutation
  -- (jamais éditable directement par l'utilisateur) — évite de recalculer la
  -- somme des affectations à chaque lecture de liste.
  status text not null default 'upcoming'
    check (status in ('upcoming', 'due_today', 'partially_paid', 'paid', 'late', 'cancelled', 'disputed')),
  notes text,
  cancelled_at timestamptz,
  cancelled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_installments_plan on public.payment_installments(payment_plan_id);
create index if not exists idx_payment_installments_workspace on public.payment_installments(workspace_id);

alter table public.payment_installments enable row level security;
create policy "payment_installments_all_authenticated" on public.payment_installments
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.payment_installments
  for each row execute function public.set_updated_at();

-- Un paiement réellement reçu. Peut exister sans être encore affecté à une
-- échéance ("À affecter" — voir payment_allocations) : payment_plan_id reste
-- obligatoire (on sait toujours de quel dossier il relève), mais l'affectation
-- fine aux échéances est une étape distincte, potentiellement ultérieure.
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id),
  payment_plan_id uuid not null references public.payment_plans(id) on delete restrict,
  amount numeric not null check (amount > 0),
  currency text not null default 'EUR',
  received_at date not null,
  method text not null default 'transfer'
    check (method in ('transfer', 'card', 'direct_debit', 'check', 'cash', 'offset', 'other')),
  reference text,
  comment text,
  attachment_url text,
  is_cancelled boolean not null default false,
  cancelled_reason text,
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id) on delete set null,
  is_disputed boolean not null default false,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payments_plan on public.payments(payment_plan_id);
create index if not exists idx_payments_workspace on public.payments(workspace_id);

alter table public.payments enable row level security;
create policy "payments_all_authenticated" on public.payments
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.payments
  for each row execute function public.set_updated_at();

-- Répartition d'un paiement sur une ou plusieurs échéances (et inversement,
-- une échéance peut recevoir plusieurs paiements). C'est la table qui rend
-- possibles les paiements partiels et les paiements répartis.
create table if not exists public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id),
  payment_id uuid not null references public.payments(id) on delete cascade,
  installment_id uuid not null references public.payment_installments(id) on delete restrict,
  allocated_amount numeric not null check (allocated_amount > 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (payment_id, installment_id)
);

create index if not exists idx_payment_allocations_payment on public.payment_allocations(payment_id);
create index if not exists idx_payment_allocations_installment on public.payment_allocations(installment_id);

alter table public.payment_allocations enable row level security;
create policy "payment_allocations_all_authenticated" on public.payment_allocations
  for all to authenticated using (true) with check (true);

-- Historique des corrections d'un paiement (jamais de suppression silencieuse).
create table if not exists public.payment_corrections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id),
  payment_id uuid not null references public.payments(id) on delete cascade,
  field text not null,
  old_value text,
  new_value text,
  reason text not null,
  corrected_by uuid references public.profiles(id) on delete set null,
  corrected_at timestamptz not null default now()
);

create index if not exists idx_payment_corrections_payment on public.payment_corrections(payment_id);

alter table public.payment_corrections enable row level security;
create policy "payment_corrections_all_authenticated" on public.payment_corrections
  for all to authenticated using (true) with check (true);

-- Relances effectuées sur un dossier de paiement en retard.
create table if not exists public.payment_reminders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id),
  payment_plan_id uuid not null references public.payment_plans(id) on delete cascade,
  note text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_payment_reminders_plan on public.payment_reminders(payment_plan_id);

alter table public.payment_reminders enable row level security;
create policy "payment_reminders_all_authenticated" on public.payment_reminders
  for all to authenticated using (true) with check (true);

-- ============================================================
-- C. Migration des données historiques (idempotente : ignore les lignes déjà
--    migrées si la migration est rejouée par accident, via des tables de
--    correspondance temporaires reconstruites à chaque exécution).
-- ============================================================
do $$
declare
  legacy_installments_exists boolean;
  legacy_payments_exists boolean;
  inst record;
  pay record;
  plan_key text;
  plan_id uuid;
  new_installment_id uuid;
  new_type text;
begin
  select exists(select 1 from information_schema.tables where table_schema = 'public' and table_name = 'installments_legacy')
    into legacy_installments_exists;
  select exists(select 1 from information_schema.tables where table_schema = 'public' and table_name = 'payments_legacy')
    into legacy_payments_exists;

  if not legacy_installments_exists then
    return; -- rien à migrer (installation neuve, ou déjà migré et tables déjà nettoyées)
  end if;

  -- Ne migre rien si déjà fait (idempotence sur un rejeu accidentel).
  if exists (select 1 from public.payment_plans limit 1) then
    return;
  end if;

  create temporary table map_plan (plan_key text primary key, plan_id uuid) on commit drop;
  create temporary table map_installment (old_id uuid primary key, new_id uuid) on commit drop;

  -- Un dossier de paiement par regroupement (abonnement > affaire > prospect),
  -- construit à partir des échéances existantes.
  for inst in
    select *,
      coalesce(subscription_id::text, '') || '|' || coalesce(deal_id::text, '') || '|' || prospect_id::text as grp_key
    from public.installments_legacy
    order by created_at asc
  loop
    plan_key := inst.grp_key;

    select pp.plan_id into plan_id from map_plan pp where pp.plan_key = plan_key;

    if plan_id is null then
      insert into public.payment_plans (
        workspace_id, prospect_id, deal_id, subscription_id, total_amount, currency,
        deposit_type, deposit_value, created_by, updated_by, created_at, updated_at
      )
      select
        inst.workspace_id, inst.prospect_id, inst.deal_id, inst.subscription_id,
        coalesce(
          (select sum(il.amount_due)
           from public.installments_legacy il
           where coalesce(il.subscription_id::text, '') || '|' || coalesce(il.deal_id::text, '') || '|' || il.prospect_id::text = plan_key),
          inst.amount_due
        ),
        inst.currency,
        'none', 0,
        null, null, now(), now()
      returning id into plan_id;

      insert into map_plan (plan_key, plan_id) values (plan_key, plan_id);
    end if;

    new_type := case inst.installment_type
      when 'deposit' then 'deposit'
      when 'balance' then 'balance'
      else 'installment'
    end;

    insert into public.payment_installments (
      workspace_id, payment_plan_id, type, sequence_number, installment_count, due_date,
      expected_amount, status, notes, cancelled_at, cancelled_reason, created_at, updated_at
    ) values (
      inst.workspace_id, plan_id, new_type, inst.installment_number, inst.installment_count, inst.due_date,
      inst.amount_due, inst.status, inst.notes, inst.cancelled_at, inst.cancelled_reason, inst.created_at, inst.updated_at
    ) returning id into new_installment_id;

    insert into map_installment (old_id, new_id) values (inst.id, new_installment_id);

    -- L'acompte détecté sur une échéance de type 'deposit' devient la valeur
    -- de référence du plan (fixe, puisque l'ancien modèle ne connaissait pas
    -- de pourcentage a posteriori).
    if inst.installment_type = 'deposit' then
      update public.payment_plans set deposit_type = 'fixed', deposit_value = inst.amount_due where id = plan_id;
    end if;
  end loop;

  if legacy_payments_exists then
    for pay in select * from public.payments_legacy order by created_at asc loop
      declare
        target_plan_id uuid;
        target_installment_id uuid;
        new_payment_id uuid;
      begin
        if pay.installment_id is not null then
          select new_id into target_installment_id from map_installment where old_id = pay.installment_id;
        end if;

        if target_installment_id is not null then
          select payment_plan_id into target_plan_id from public.payment_installments where id = target_installment_id;
        else
          -- Paiement libre (jamais rattaché à une échéance) : on le rattache
          -- au dossier le plus ancien du même prospect, ou on en crée un
          -- minimal s'il n'en existe aucun, pour ne jamais perdre l'historique.
          select pp.id into target_plan_id
          from public.payment_plans pp
          where pp.prospect_id = pay.prospect_id
          order by pp.created_at asc
          limit 1;

          if target_plan_id is null then
            insert into public.payment_plans (
              workspace_id, prospect_id, total_amount, currency, deposit_type, deposit_value, notes, created_at, updated_at
            ) values (
              pay.workspace_id, pay.prospect_id, pay.amount, pay.currency, 'none', 0,
              'Dossier créé automatiquement lors de la migration 0010 pour un paiement libre historique.',
              now(), now()
            ) returning id into target_plan_id;
          end if;
        end if;

        insert into public.payments (
          workspace_id, payment_plan_id, amount, currency, received_at, method, reference, comment,
          attachment_url, is_cancelled, cancelled_reason, cancelled_at, cancelled_by, recorded_by, created_at, updated_at
        ) values (
          pay.workspace_id, target_plan_id, pay.amount, pay.currency, pay.received_at, pay.method, pay.reference, pay.comment,
          pay.attachment_url, pay.is_cancelled, pay.cancelled_reason, pay.cancelled_at, pay.cancelled_by, pay.recorded_by, pay.created_at, pay.updated_at
        ) returning id into new_payment_id;

        if target_installment_id is not null and not pay.is_cancelled then
          insert into public.payment_allocations (workspace_id, payment_id, installment_id, allocated_amount, created_at)
          values (pay.workspace_id, new_payment_id, target_installment_id, pay.amount, pay.created_at);
        end if;
      end;
    end loop;
  end if;
end $$;
