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
-- Cette migration :
--   1) reproduit le filet de sécurité de 0009 (assigne les éventuelles
--      lignes encore orphelines au workspace par défaut "wenoble", créé
--      s'il n'existe pas) — normalement un no-op si les backfills 0009,
--      0035 et 0041 ont déjà tout couvert ;
--   2) rend workspace_id NOT NULL sur les 17 tables encore nullable.
--
-- Si une table contient encore des lignes orphelines qu'aucun fallback ne
-- peut raisonnablement rattacher, l'étape 2 échouera avec une erreur
-- Postgres explicite nommant la table concernée — c'est volontaire (pas de
-- correction silencieuse de données qu'on ne peut pas garantir correctes).

begin;

do $$
declare
  default_workspace_id uuid;
begin
  select id into default_workspace_id from public.workspaces where slug = 'wenoble';

  if default_workspace_id is null then
    insert into public.workspaces (name, slug)
    values ('Wenoble', 'wenoble')
    returning id into default_workspace_id;
  end if;

  update public.pipelines set workspace_id = default_workspace_id where workspace_id is null;
  update public.pipeline_stages set workspace_id = default_workspace_id where workspace_id is null;
  update public.prospects set workspace_id = default_workspace_id where workspace_id is null;
  update public.deals set workspace_id = default_workspace_id where workspace_id is null;
  update public.activities set workspace_id = default_workspace_id where workspace_id is null;
  update public.notes set workspace_id = default_workspace_id where workspace_id is null;
  update public.comments set workspace_id = default_workspace_id where workspace_id is null;
  update public.tasks set workspace_id = default_workspace_id where workspace_id is null;
  update public.sources set workspace_id = default_workspace_id where workspace_id is null;
  update public.deal_stage_transitions set workspace_id = default_workspace_id where workspace_id is null;
  update public.communication_meetings set workspace_id = default_workspace_id where workspace_id is null;
  update public.prospect_emails set workspace_id = default_workspace_id where workspace_id is null;
  update public.revenue_objectives set workspace_id = default_workspace_id where workspace_id is null;
  update public.subscriptions set workspace_id = default_workspace_id where workspace_id is null;
  update public.subscription_amount_history set workspace_id = default_workspace_id where workspace_id is null;
  update public.installments set workspace_id = default_workspace_id where workspace_id is null;
  update public.payments set workspace_id = default_workspace_id where workspace_id is null;
end $$;

alter table public.pipelines alter column workspace_id set not null;
alter table public.pipeline_stages alter column workspace_id set not null;
alter table public.prospects alter column workspace_id set not null;
alter table public.deals alter column workspace_id set not null;
alter table public.activities alter column workspace_id set not null;
alter table public.notes alter column workspace_id set not null;
alter table public.comments alter column workspace_id set not null;
alter table public.tasks alter column workspace_id set not null;
alter table public.sources alter column workspace_id set not null;
alter table public.deal_stage_transitions alter column workspace_id set not null;
alter table public.communication_meetings alter column workspace_id set not null;
alter table public.prospect_emails alter column workspace_id set not null;
alter table public.revenue_objectives alter column workspace_id set not null;
alter table public.subscriptions alter column workspace_id set not null;
alter table public.subscription_amount_history alter column workspace_id set not null;
alter table public.installments alter column workspace_id set not null;
alter table public.payments alter column workspace_id set not null;

commit;
