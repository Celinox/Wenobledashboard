-- ============================================================
-- 0011_fix_payment_fk_names.sql
-- La migration 0010 a renommé l'ancienne table `payments` en
-- `payments_legacy` SANS renommer ses contraintes (comportement normal de
-- Postgres) : `payments_recorded_by_fkey` et `payments_cancelled_by_fkey`
-- restent donc portées par `payments_legacy`. La nouvelle table `payments`,
-- recréée avec les mêmes noms de colonnes, a donc reçu des noms de
-- contrainte auto-générés différents (suffixe `1`) pour éviter la collision
-- — l'API (PostgREST) ne reconnaissait alors plus la relation attendue par
-- le code applicatif (`payments_recorded_by_fkey`).
--
-- Cette migration renomme explicitement les contraintes concernées pour que
-- les noms attendus par le code soient stables et sans ambiguïté, aussi bien
-- sur la nouvelle table que sur l'ancienne (renommée par cohérence).
--
-- Purement une renomination de contraintes existantes : aucune donnée,
-- colonne ou relation n'est modifiée.
-- ============================================================

do $$
begin
  -- Nouvelle table `payments` : noms auto-générés en collision avec
  -- `payments_legacy` (suffixe numérique ajouté par Postgres).
  if exists (
    select 1 from pg_constraint
    where conname = 'payments_recorded_by_fkey1' and conrelid = 'public.payments'::regclass
  ) then
    alter table public.payments rename constraint payments_recorded_by_fkey1 to payments_recorded_by_fkey;
  end if;

  if exists (
    select 1 from pg_constraint
    where conname = 'payments_cancelled_by_fkey1' and conrelid = 'public.payments'::regclass
  ) then
    alter table public.payments rename constraint payments_cancelled_by_fkey1 to payments_cancelled_by_fkey;
  end if;

  -- Ancienne table (legacy) : libère les noms ci-dessus si elle les détient
  -- encore, et leur donne un nom explicite qui la référence clairement.
  if exists (
    select 1 from pg_constraint
    where conname = 'payments_recorded_by_fkey' and conrelid = 'public.payments_legacy'::regclass
  ) then
    alter table public.payments_legacy rename constraint payments_recorded_by_fkey to payments_legacy_recorded_by_fkey;
  end if;

  if exists (
    select 1 from pg_constraint
    where conname = 'payments_cancelled_by_fkey' and conrelid = 'public.payments_legacy'::regclass
  ) then
    alter table public.payments_legacy rename constraint payments_cancelled_by_fkey to payments_legacy_cancelled_by_fkey;
  end if;
end $$;

notify pgrst, 'reload schema';
