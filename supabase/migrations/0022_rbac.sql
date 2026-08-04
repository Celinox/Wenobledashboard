-- ============================================================
-- 0022_rbac.sql
-- Socle du système de rôles et permissions transversal.
--
-- Principe : le rôle global historique (workspace_members.role, texte
-- owner/admin/manager/member/viewer) N'EST PAS TOUCHÉ — toutes les
-- vérifications existantes (canSeeAllConfidential*, requireConnectionsManager,
-- etc.) continuent de fonctionner à l'identique, zéro risque de régression.
--
-- Ce qui est ajouté par-dessus, additif :
--   - un catalogue global de permissions (clé stable module.action.scope) ;
--   - des rôles PAR WORKSPACE (workspace_roles), un jeu de 5 lignes système
--     créé automatiquement pour chaque workspace (existant ou futur, via
--     trigger) + possibilité de rôles personnalisés ;
--   - workspace_role_permissions : quelles permissions chaque rôle accorde ;
--   - workspace_members.role_id : pointeur vers la ligne workspace_roles
--     correspondant au rôle texte actuel (backfill automatique) ;
--   - workspace_teams / workspace_team_members : équipes (schéma préparé,
--     pas encore exposé en UI dans cette phase) ;
--   - resource_permissions : accès/refus explicites par ressource, avec
--     expiration (schéma préparé, pas encore exposé en UI) ;
--   - permission_audit_logs : journal des changements de permissions.
--
-- Déploiement volontairement progressif (voir compte rendu) : seuls les
-- modules Membres / Rôles / Audit s'appuient réellement sur ce nouveau
-- moteur dans cette phase. Les autres modules restent sur les checks
-- existants jusqu'à une passe ultérieure — cohérent avec la recommandation
-- de rollout par étapes plutôt qu'un remplacement brutal.
-- ============================================================

-- ============================================================
-- A. Catalogue global des permissions
-- ============================================================
create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  module text not null,
  action text not null,
  scope_type text,
  description text not null,
  is_sensitive boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at before update on public.permissions
  for each row execute function public.set_updated_at();

-- ============================================================
-- B. Rôles par workspace
-- ============================================================
create table if not exists public.workspace_roles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  description text,
  role_key text check (role_key in ('owner', 'admin', 'manager', 'member', 'viewer')),
  is_system boolean not null default false,
  is_active boolean not null default true,
  created_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (workspace_id, role_key),
  constraint workspace_roles_system_has_key check (not is_system or role_key is not null)
);

create index if not exists workspace_roles_workspace_idx on public.workspace_roles(workspace_id);

alter table public.workspace_roles enable row level security;
create policy "workspace_roles_all_authenticated" on public.workspace_roles
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.workspace_roles
  for each row execute function public.set_updated_at();

create table if not exists public.workspace_role_permissions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  role_id uuid not null references public.workspace_roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  scope text not null default 'workspace',
  configuration jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (role_id, permission_id)
);

create index if not exists workspace_role_permissions_role_idx on public.workspace_role_permissions(role_id);

alter table public.workspace_role_permissions enable row level security;
create policy "workspace_role_permissions_all_authenticated" on public.workspace_role_permissions
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.workspace_role_permissions
  for each row execute function public.set_updated_at();

-- Pointeur du rôle texte historique vers sa ligne workspace_roles — les
-- checks existants continuent de lire `workspace_members.role` (inchangé) ;
-- role_id est le nouveau chemin utilisé par le service d'autorisation.
alter table public.workspace_members add column if not exists role_id uuid references public.workspace_roles(id) on delete set null;
alter table public.workspace_members add column if not exists suspended_at timestamptz;
alter table public.workspace_members add column if not exists removed_at timestamptz;
alter table public.workspace_members add column if not exists last_active_at timestamptz;

-- ============================================================
-- C. Équipes (schéma préparé — pas d'UI dans cette phase)
-- ============================================================
create table if not exists public.workspace_teams (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  description text,
  manager_user_id uuid references public.profiles(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

alter table public.workspace_teams enable row level security;
create policy "workspace_teams_all_authenticated" on public.workspace_teams
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.workspace_teams
  for each row execute function public.set_updated_at();

create table if not exists public.workspace_team_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  team_id uuid not null references public.workspace_teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_role text not null default 'member' check (team_role in ('manager', 'member')),
  created_at timestamptz not null default now(),
  unique (team_id, user_id)
);

alter table public.workspace_team_members enable row level security;
create policy "workspace_team_members_all_authenticated" on public.workspace_team_members
  for all to authenticated using (true) with check (true);

-- ============================================================
-- D. Accès explicites par ressource (schéma préparé — pas d'UI dans cette phase)
-- ============================================================
create table if not exists public.resource_permissions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  resource_type text not null,
  resource_id uuid not null,
  user_id uuid references public.profiles(id) on delete cascade,
  team_id uuid references public.workspace_teams(id) on delete cascade,
  permission_key text not null,
  effect text not null default 'allow' check (effect in ('allow', 'deny')),
  scope text,
  starts_at timestamptz,
  expires_at timestamptz,
  granted_by_user_id uuid references public.profiles(id) on delete set null,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resource_permissions_subject check (user_id is not null or team_id is not null)
);

create index if not exists resource_permissions_lookup_idx on public.resource_permissions(workspace_id, resource_type, resource_id);
create index if not exists resource_permissions_user_idx on public.resource_permissions(user_id);

alter table public.resource_permissions enable row level security;
create policy "resource_permissions_all_authenticated" on public.resource_permissions
  for all to authenticated using (true) with check (true);

-- ============================================================
-- E. Journal d'audit des permissions
-- ============================================================
create table if not exists public.permission_audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  target_user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  resource_type text,
  resource_id uuid,
  old_value jsonb,
  new_value jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists permission_audit_logs_workspace_idx on public.permission_audit_logs(workspace_id, created_at desc);

alter table public.permission_audit_logs enable row level security;
create policy "permission_audit_logs_all_authenticated" on public.permission_audit_logs
  for all to authenticated using (true) with check (true);

-- ============================================================
-- F. Auto-création des 5 rôles système à la création d'un workspace
-- ============================================================
create or replace function public.create_default_workspace_roles()
returns trigger as $$
begin
  insert into public.workspace_roles (workspace_id, name, role_key, is_system)
  values
    (new.id, 'Propriétaire', 'owner', true),
    (new.id, 'Administrateur', 'admin', true),
    (new.id, 'Manager', 'manager', true),
    (new.id, 'Membre', 'member', true),
    (new.id, 'Observateur', 'viewer', true)
  on conflict (workspace_id, role_key) do nothing;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists workspace_created_default_roles on public.workspaces;
create trigger workspace_created_default_roles
  after insert on public.workspaces
  for each row execute function public.create_default_workspace_roles();

-- ============================================================
-- G. Backfill : workspaces existants + rattachement des membres
-- ============================================================
insert into public.workspace_roles (workspace_id, name, role_key, is_system)
select w.id, r.name, r.role_key, true
from public.workspaces w
cross join (values
  ('Propriétaire', 'owner'),
  ('Administrateur', 'admin'),
  ('Manager', 'manager'),
  ('Membre', 'member'),
  ('Observateur', 'viewer')
) as r(name, role_key)
on conflict (workspace_id, role_key) do nothing;

update public.workspace_members m
set role_id = wr.id
from public.workspace_roles wr
where wr.workspace_id = m.workspace_id
  and wr.role_key = m.role
  and m.role_id is null;

-- ============================================================
-- H. Catalogue de permissions (seed)
-- ============================================================
insert into public.permissions (key, module, action, scope_type, description, is_sensitive) values
  ('workspace.view', 'workspace', 'view', 'workspace', 'Voir le workspace', false),
  ('workspace.update', 'workspace', 'update', 'workspace', 'Modifier les informations générales', false),
  ('workspace.branding.manage', 'workspace', 'manage', 'workspace', 'Gérer le logo et la marque', false),
  ('workspace.transfer_ownership', 'workspace', 'transfer_ownership', 'workspace', 'Transférer la propriété du workspace', true),
  ('workspace.close', 'workspace', 'close', 'workspace', 'Fermer le workspace', true),
  ('workspace.delete', 'workspace', 'delete', 'workspace', 'Supprimer le workspace', true),

  ('members.view', 'members', 'view', 'workspace', 'Voir les membres', false),
  ('members.invite', 'members', 'invite', 'workspace', 'Inviter un membre', false),
  ('members.update', 'members', 'update', 'workspace', 'Modifier un membre', false),
  ('members.suspend', 'members', 'suspend', 'workspace', 'Suspendre un membre', true),
  ('members.remove', 'members', 'remove', 'workspace', 'Retirer un membre', true),
  ('members.role.assign', 'members', 'role_assign', 'workspace', 'Attribuer un rôle', true),
  ('roles.manage', 'members', 'roles_manage', 'workspace', 'Créer / modifier / archiver des rôles', true),

  ('teams.view', 'teams', 'view', 'workspace', 'Voir les équipes', false),
  ('teams.manage', 'teams', 'manage', 'workspace', 'Gérer les équipes', false),

  ('crm.view.workspace', 'crm', 'view', 'workspace', 'Voir toutes les affaires du workspace', false),
  ('crm.view.assigned', 'crm', 'view', 'assigned', 'Voir ses affaires', false),
  ('crm.deal.create', 'crm', 'create', 'workspace', 'Créer une affaire', false),
  ('crm.deal.update', 'crm', 'update', 'workspace', 'Modifier une affaire', false),
  ('crm.deal.delete', 'crm', 'delete', 'workspace', 'Supprimer une affaire', true),
  ('crm.deal.reassign', 'crm', 'reassign', 'workspace', 'Changer le responsable d’une affaire', false),
  ('crm.pipeline.manage', 'crm', 'pipeline_manage', 'workspace', 'Gérer le pipeline et les étapes', false),
  ('crm.source.manage', 'crm', 'source_manage', 'workspace', 'Gérer les sources', false),
  ('crm.stats.view', 'crm', 'stats_view', 'workspace', 'Voir les statistiques commerciales', false),
  ('crm.export', 'crm', 'export', 'workspace', 'Exporter le CRM', true),

  ('prospect.view', 'prospect', 'view', 'workspace', 'Voir les prospects', false),
  ('prospect.create', 'prospect', 'create', 'workspace', 'Créer un prospect', false),
  ('prospect.update', 'prospect', 'update', 'workspace', 'Modifier un prospect', false),
  ('prospect.delete', 'prospect', 'delete', 'workspace', 'Supprimer un prospect', true),
  ('prospect.import', 'prospect', 'import', 'workspace', 'Importer des prospects', false),
  ('prospect.export', 'prospect', 'export', 'workspace', 'Exporter les prospects', true),

  ('sales.proposal.view', 'sales', 'view', 'workspace', 'Voir les propositions commerciales', false),
  ('sales.proposal.create', 'sales', 'create', 'workspace', 'Créer une proposition commerciale', false),
  ('sales.proposal.validate', 'sales', 'validate', 'workspace', 'Valider une proposition commerciale', true),
  ('sales.quote.view', 'sales', 'quote_view', 'workspace', 'Voir les devis', false),
  ('sales.amount.view', 'sales', 'amount_view', 'workspace', 'Voir les montants et marges', true),
  ('sales.export', 'sales', 'export', 'workspace', 'Exporter les données de vente', true),

  ('internal_project.view.workspace', 'internal_project', 'view', 'workspace', 'Voir tous les projets internes', false),
  ('internal_project.view.assigned', 'internal_project', 'view', 'assigned', 'Voir les projets internes auxquels on participe', false),
  ('internal_project.view.confidential', 'internal_project', 'view', 'confidential', 'Voir les projets internes confidentiels', true),
  ('internal_project.create', 'internal_project', 'create', 'workspace', 'Créer un projet interne', false),
  ('internal_project.update', 'internal_project', 'update', 'workspace', 'Modifier un projet interne', false),
  ('internal_project.archive', 'internal_project', 'archive', 'workspace', 'Archiver un projet interne', false),
  ('internal_project.delete', 'internal_project', 'delete', 'workspace', 'Supprimer un projet interne', true),
  ('internal_project.task.manage', 'internal_project', 'task_manage', 'workspace', 'Gérer les tâches des projets internes', false),

  ('client_project.view.workspace', 'client_project', 'view', 'workspace', 'Voir tous les projets clients', false),
  ('client_project.view.assigned', 'client_project', 'view', 'assigned', 'Voir les projets clients attribués', false),
  ('client_project.view.confidential', 'client_project', 'view', 'confidential', 'Voir les projets clients confidentiels', true),
  ('client_project.create', 'client_project', 'create', 'workspace', 'Créer un projet client', false),
  ('client_project.update', 'client_project', 'update', 'workspace', 'Modifier un projet client', false),
  ('client_project.archive', 'client_project', 'archive', 'workspace', 'Archiver un projet client', false),
  ('client_project.delete', 'client_project', 'delete', 'workspace', 'Supprimer un projet client', true),
  ('client_project.member.manage', 'client_project', 'member_manage', 'workspace', 'Ajouter/retirer des membres et participants', false),
  ('client_project.custom_field.manage', 'client_project', 'custom_field_manage', 'workspace', 'Gérer les champs personnalisés', false),
  ('client_project.template.manage', 'client_project', 'template_manage', 'workspace', 'Gérer les modèles de projet', false),

  ('task.view.assigned', 'task', 'view', 'assigned', 'Voir ses tâches', false),
  ('task.view.project', 'task', 'view', 'project', 'Voir les tâches d’un projet accessible', false),
  ('task.view.all', 'task', 'view', 'all', 'Voir toutes les tâches du workspace', false),
  ('task.create', 'task', 'create', 'workspace', 'Créer une tâche', false),
  ('task.update', 'task', 'update', 'workspace', 'Modifier une tâche', false),
  ('task.delete', 'task', 'delete', 'workspace', 'Supprimer une tâche', true),
  ('task.assign', 'task', 'assign', 'workspace', 'Attribuer une tâche', false),
  ('task.participant.manage', 'task', 'participant_manage', 'workspace', 'Gérer les participants d’une tâche', false),
  ('task.status.update', 'task', 'status_update', 'workspace', 'Changer le statut d’une tâche', false),
  ('task.comment', 'task', 'comment', 'workspace', 'Commenter une tâche', false),

  ('admin.view', 'admin', 'view', 'workspace', 'Voir la vue d’ensemble ADMIN', false),
  ('admin.subscription.view', 'admin', 'subscription_view', 'workspace', 'Voir les abonnements', false),
  ('admin.subscription.manage', 'admin', 'subscription_manage', 'workspace', 'Créer / modifier / annuler un abonnement', false),
  ('admin.payment.view', 'admin', 'payment_view', 'workspace', 'Voir les paiements', true),
  ('admin.payment.record', 'admin', 'payment_record', 'workspace', 'Enregistrer un paiement', true),
  ('admin.payment.cancel', 'admin', 'payment_cancel', 'workspace', 'Annuler un paiement', true),
  ('admin.mrr.view', 'admin', 'mrr_view', 'workspace', 'Voir le MRR / ARR', true),
  ('admin.export', 'admin', 'export', 'workspace', 'Exporter les données financières', true),

  ('document.view', 'document', 'view', 'workspace', 'Voir les documents', false),
  ('document.upload', 'document', 'upload', 'workspace', 'Ajouter un document', false),
  ('document.archive', 'document', 'archive', 'workspace', 'Archiver un document', false),
  ('document.delete', 'document', 'delete', 'workspace', 'Supprimer un document', true),
  ('document.confidential.view', 'document', 'view_confidential', 'confidential', 'Voir les documents confidentiels', true),

  ('meeting.view', 'meeting', 'view', 'workspace', 'Voir les réunions', false),
  ('meeting.manage', 'meeting', 'manage', 'workspace', 'Créer / modifier une réunion', false),
  ('meeting.transcript.view', 'meeting', 'transcript_view', 'workspace', 'Voir les transcriptions', true),

  ('integrations.view', 'integrations', 'view', 'workspace', 'Voir les connexions API', false),
  ('integrations.manage', 'integrations', 'manage', 'workspace', 'Ajouter / modifier / supprimer une connexion', true),
  ('integrations.logs.view', 'integrations', 'logs_view', 'workspace', 'Voir les logs de synchronisation', true),

  ('settings.view', 'settings', 'view', 'workspace', 'Voir les paramètres', false),
  ('settings.manage', 'settings', 'manage', 'workspace', 'Modifier les paramètres du workspace', false),

  ('search.financial.view', 'search', 'financial_view', 'workspace', 'Voir les résultats financiers dans la recherche', true),
  ('search.confidential.view', 'search', 'confidential_view', 'workspace', 'Voir les résultats confidentiels dans la recherche', true),

  ('export.self', 'export', 'self', 'self', 'Exporter ses propres données', false),
  ('export.team', 'export', 'team', 'team', 'Exporter les données de son équipe', false),
  ('export.workspace', 'export', 'workspace', 'workspace', 'Exporter tout le workspace', true),

  ('audit.view', 'audit', 'view', 'workspace', 'Voir le journal d’audit', true),
  ('audit.export', 'audit', 'export', 'workspace', 'Exporter le journal d’audit', true)
on conflict (key) do nothing;

-- ============================================================
-- I. Attribution des permissions par défaut, par rôle système
-- ============================================================
create or replace function public.grant_permissions_to_role(p_role_key text, p_keys text[])
returns void as $$
begin
  insert into public.workspace_role_permissions (workspace_id, role_id, permission_id, scope)
  select wr.workspace_id, wr.id, p.id, coalesce(p.scope_type, 'workspace')
  from public.workspace_roles wr
  join public.permissions p on p.key = any(p_keys)
  where wr.role_key = p_role_key
  on conflict (role_id, permission_id) do nothing;
end;
$$ language plpgsql;

-- Propriétaire : toutes les permissions existantes.
insert into public.workspace_role_permissions (workspace_id, role_id, permission_id, scope)
select wr.workspace_id, wr.id, p.id, coalesce(p.scope_type, 'workspace')
from public.workspace_roles wr
cross join public.permissions p
where wr.role_key = 'owner'
on conflict (role_id, permission_id) do nothing;

-- Administrateur : tout sauf la gouvernance du workspace lui-même.
select public.grant_permissions_to_role('admin', (
  select array_agg(key) from public.permissions
  where key not in ('workspace.transfer_ownership', 'workspace.close', 'workspace.delete')
));

select public.grant_permissions_to_role('manager', array[
  'workspace.view', 'members.view', 'teams.view',
  'crm.view.assigned', 'crm.deal.create', 'crm.deal.update', 'crm.deal.reassign', 'crm.stats.view',
  'prospect.view', 'prospect.create', 'prospect.update',
  'sales.proposal.view', 'sales.proposal.create', 'sales.quote.view',
  'internal_project.view.assigned', 'internal_project.create', 'internal_project.update', 'internal_project.task.manage',
  'client_project.view.assigned', 'client_project.create', 'client_project.update', 'client_project.member.manage',
  'task.view.project', 'task.create', 'task.update', 'task.assign', 'task.participant.manage', 'task.status.update', 'task.comment',
  'admin.subscription.view',
  'document.view', 'document.upload', 'document.archive',
  'meeting.view', 'meeting.manage',
  'settings.view',
  'export.team'
]);

select public.grant_permissions_to_role('member', array[
  'workspace.view', 'members.view',
  'crm.view.assigned', 'crm.deal.create', 'crm.deal.update',
  'prospect.view', 'prospect.create', 'prospect.update',
  'sales.proposal.view', 'sales.quote.view',
  'internal_project.view.assigned',
  'client_project.view.assigned',
  'task.view.assigned', 'task.create', 'task.update', 'task.status.update', 'task.comment',
  'document.view', 'document.upload',
  'meeting.view',
  'settings.view',
  'export.self'
]);

select public.grant_permissions_to_role('viewer', array[
  'workspace.view',
  'crm.view.assigned',
  'prospect.view',
  'sales.proposal.view', 'sales.quote.view',
  'internal_project.view.assigned',
  'client_project.view.assigned',
  'task.view.assigned',
  'document.view',
  'meeting.view',
  'settings.view'
]);

drop function public.grant_permissions_to_role(text, text[]);
