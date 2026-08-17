-- 0053_rls_block_portal_from_internal_tables.sql
--
-- Contexte (audit sécurité P0) : ce projet n'a pas de clé service_role,
-- seulement la clé anon publique. La quasi-totalité des policies RLS sont
-- `for all to authenticated using (true)` — la seule vraie protection est
-- appliquée côté code applicatif (workspace_id vérifié dans chaque server
-- action). Or les comptes du portail client (`portal_users`, migration 0024)
-- sont de VRAIS comptes `auth.users`, donc pleinement `authenticated`.
-- Un contact client authentifié pouvait donc en théorie interroger
-- directement l'API PostgREST de Supabase (hors du code Next.js, avec son
-- propre JWT) et lire/écrire n'importe quelle table de n'importe quel
-- workspace : CRM, Finance, Ventes, projets internes, etc.
--
-- Cette migration ferme ce trou pour toutes les tables qui n'ont jamais
-- vocation à être lues par un compte portail, en ajoutant une condition
-- "l'appelant n'est pas un portal_user" à chaque policy RLS actuellement
-- `using (true)`. Les tables réellement consultées par le code portail
-- (src/lib/portal/*.ts, src/lib/tickets/*.ts, src/app/portal/**) sont
-- explicitement exclues de ce durcissement : leur filtrage fin reste, comme
-- avant, assuré par le code applicatif (limitation déjà connue et
-- documentée par l'audit — corriger cela en profondeur est un chantier à
-- part, pas traité ici pour éviter une réécriture massive et risquée).
--
-- Aucune régression attendue côté utilisateurs internes : le filtre ne
-- s'applique qu'aux lignes où auth.uid() correspond à un portal_users.id ;
-- un membre interne n'y figure jamais.

do $$
declare
  -- Tables réellement lues/écrites par le code portail avec la session du
  -- contact client (RLS active) — ne pas toucher à leur policy ici.
  portal_visible_tables text[] := array[
    'portal_users',
    'client_project_portals',
    'client_project_portal_members',
    'client_projects',
    'client_project_tasks',
    'client_project_milestones',
    'client_project_documents',
    'client_project_timeline_events',
    'client_project_approvals',
    'client_project_approval_responses',
    'client_project_task_comments',
    'client_project_activity_logs',
    'support_tickets',
    'support_ticket_messages',
    'support_ticket_attachments',
    -- Lookups de nom en lecture seule utilisés pour l'enrichissement des
    -- tickets et projets côté portail (assignee_name / company_name).
    'profiles',
    'prospects'
  ];
  block_expr text := 'not exists (select 1 from public.portal_users pu where pu.id = auth.uid())';
  pol record;
  n int := 0;
begin
  for pol in
    select tablename, policyname, with_check
    from pg_policies
    where schemaname = 'public'
      and qual = 'true'
      and tablename <> all (portal_visible_tables)
  loop
    if pol.with_check is not null then
      execute format(
        'alter policy %I on public.%I using (%s) with check (%s)',
        pol.policyname, pol.tablename, block_expr, block_expr
      );
    else
      execute format(
        'alter policy %I on public.%I using (%s)',
        pol.policyname, pol.tablename, block_expr
      );
    end if;
    n := n + 1;
  end loop;

  raise notice '0053: % policies durcies contre les comptes portail.', n;
end $$;

-- Vérification manuelle après application : cette requête doit ne renvoyer
-- que les tables de portal_visible_tables ci-dessus (ou aucune ligne).
-- select tablename, policyname from pg_policies
-- where schemaname = 'public' and qual = 'true';
