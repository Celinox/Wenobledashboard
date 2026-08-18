-- 0054_workspace_id_not_null.sql
--
-- Contexte (audit sécurité/intégrité P0) : migration 0009 a ajouté
-- workspace_id en NULLABLE sur les tables métier historiques, "par
-- prudence", sans jamais revenir le rendre obligatoire. Deux régressions
-- silencieuses documentées dans l'historique des migrations en ont déjà
-- résulté (0035 : réunions/e-mails créés sans workspace_id, invisibles aux
-- requêtes filtrées ; 0041 : même bug sur les étapes de pipeline). Sans
-- contrainte NOT NULL, ce type de bug peut réapparaître silencieusement à
-- chaque nouveau point d'écriture qui oublierait de renseigner la colonne.
--
-- v2 : la version initiale visait `installments`/`payments` par leur nom
-- d'origine (0009) — or la migration 0010 (refonte du module Paiements) les
-- a renommées en `installments_legacy`/`payments_legacy` et ne les utilise
-- plus (nouveau modèle : payment_plans/payment_installments/payments/
-- payment_allocations). Plutôt que de re-supposer des noms figés qui
-- pourraient encore avoir dérivé depuis, cette version vérifie l'existence
-- de chaque table avant d'agir dessus — idempotent et sûre à rejouer même
-- si le schéma a bougé.
--
-- Cette migration :
--   1) reproduit le filet de sécurité de 0009 (assigne les éventuelles
--      lignes encore orphelines au workspace par défaut "wenoble", créé
--      s'il n'existe pas) — normalement un no-op si les backfills 0009,
--      0035 et 0041 ont déjà tout couvert ;
--   2) rend workspace_id NOT NULL sur chaque table de la liste qui existe
--      encore sous ce nom.
--
-- Si une table contient encore des lignes orphelines qu'aucun fallback ne
-- peut raisonnablement rattacher, l'étape 2 échouera avec une erreur
-- Postgres explicite nommant la table concernée — c'est volontaire (pas de
-- correction silencieuse de données qu'on ne peut pas garantir correctes).

begin;

do $$
declare
  default_workspace_id uuid;
  tbl text;
  target_tables text[] := array[
    'pipelines', 'pipeline_stages', 'prospects', 'deals', 'activities',
    'notes', 'comments', 'tasks', 'sources', 'deal_stage_transitions',
    'communication_meetings', 'prospect_emails', 'revenue_objectives',
    'subscriptions', 'subscription_amount_history',
    'installments_legacy', 'payments_legacy'
  ];
begin
  select id into default_workspace_id from public.workspaces where slug = 'wenoble';

  if default_workspace_id is null then
    insert into public.workspaces (name, slug)
    values ('Wenoble', 'wenoble')
    returning id into default_workspace_id;
  end if;

  foreach tbl in array target_tables loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = tbl
    ) and exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = tbl and column_name = 'workspace_id'
    ) then
      execute format(
        'update public.%I set workspace_id = %L::uuid where workspace_id is null',
        tbl, default_workspace_id
      );
    else
      raise notice '0054: table public.% absente ou sans colonne workspace_id, backfill ignoré.', tbl;
    end if;
  end loop;
end $$;

do $$
declare
  tbl text;
  target_tables text[] := array[
    'pipelines', 'pipeline_stages', 'prospects', 'deals', 'activities',
    'notes', 'comments', 'tasks', 'sources', 'deal_stage_transitions',
    'communication_meetings', 'prospect_emails', 'revenue_objectives',
    'subscriptions', 'subscription_amount_history',
    'installments_legacy', 'payments_legacy'
  ];
begin
  foreach tbl in array target_tables loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = tbl
    ) and exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = tbl and column_name = 'workspace_id'
    ) then
      execute format('alter table public.%I alter column workspace_id set not null', tbl);
    else
      raise notice '0054: table public.% absente ou sans colonne workspace_id, NOT NULL ignoré.', tbl;
    end if;
  end loop;
end $$;

commit;
