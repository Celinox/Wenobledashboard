-- ============================================================
-- 0024_client_portal.sql
-- Portail client : espace séparé de l'application interne, avec ses
-- propres comptes (portal_users, authentifiés via Supabase Auth comme le
-- reste de l'app) et une couche de visibilité explicite sur les objets
-- partageables.
--
-- Principe non négociable : aucune donnée n'est visible côté portail par
-- défaut. `client_visibility`/`publication_status` valent 'internal'/
-- 'draft' par défaut partout — un objet doit être explicitement marqué
-- visible ET publié pour apparaître côté client (cf. contre-indication
-- "ne partage pas toutes les tâches par défaut").
--
-- Les comptes portail (portal_users) sont volontairement séparés de
-- `workspace_members` : ce ne sont jamais des membres du workspace, et
-- rien ne les y rattache. En revanche, pour bénéficier des mêmes garanties
-- RLS que le reste de l'app (policies "to authenticated" déjà partout,
-- aucune clé service_role disponible dans ce projet), les contacts portail
-- s'authentifient via de VRAIS comptes Supabase Auth (`auth.users`), donc
-- via `supabase.auth.signUp` / `signInWithPassword` — jamais via un système
-- de mots de passe maison. `public.profiles` reçoit donc aussi une ligne
-- pour chaque contact portail (effet de bord du trigger existant
-- handle_new_user), mais elle reste invisible partout ailleurs dans l'app
-- car aucune requête interne ne lit `profiles` sans passer par
-- `workspace_members` (jamais de ligne créée pour un contact portail).
-- C'est cette garantie applicative — pas une case à cocher dans l'UI — qui
-- empêche un contact client d'apparaître comme membre interne, et qui fait
-- qu'une session portail échoue immédiatement sur toute page interne
-- (requireActiveWorkspace() refuse tout utilisateur sans ligne
-- workspace_members active).
-- ============================================================

-- ============================================================
-- A. Comptes et accès portail
-- ============================================================
create table if not exists public.portal_users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  first_name text,
  last_name text,
  status text not null default 'active' check (status in ('active', 'suspended')),
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.portal_users enable row level security;
create policy "portal_users_all_authenticated" on public.portal_users
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.portal_users
  for each row execute function public.set_updated_at();

create table if not exists public.client_project_portal_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  portal_user_id uuid references public.portal_users(id) on delete cascade,
  invited_email text not null,
  company_id uuid references public.prospects(id) on delete set null,
  role text not null default 'contributor'
    check (role in ('admin', 'decision_maker', 'approver', 'contributor', 'observer')),
  status text not null default 'invited' check (status in ('invited', 'active', 'suspended', 'removed', 'expired')),
  invited_by_user_id uuid references public.profiles(id) on delete set null,
  invite_token text unique,
  invite_expires_at timestamptz,
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  last_accessed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists client_project_portal_members_project_user_idx
  on public.client_project_portal_members(project_id, portal_user_id) where portal_user_id is not null;
create index if not exists client_project_portal_members_project_idx on public.client_project_portal_members(project_id);
create index if not exists client_project_portal_members_token_idx on public.client_project_portal_members(invite_token);

alter table public.client_project_portal_members enable row level security;
create policy "client_project_portal_members_all_authenticated" on public.client_project_portal_members
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.client_project_portal_members
  for each row execute function public.set_updated_at();

-- ============================================================
-- B. Configuration du portail (une ligne par projet)
-- ============================================================
create table if not exists public.client_project_portals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null unique references public.client_projects(id) on delete cascade,
  status text not null default 'not_activated'
    check (status in ('not_activated', 'draft', 'active', 'suspended', 'archived')),
  title text,
  welcome_message text,
  tone text not null default 'professional' check (tone in ('professional', 'warm', 'light', 'custom')),
  accent_color text,
  cover_image_url text,
  last_published_at timestamptz,
  published_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.client_project_portals enable row level security;
create policy "client_project_portals_all_authenticated" on public.client_project_portals
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.client_project_portals
  for each row execute function public.set_updated_at();

-- ============================================================
-- C. Chronologie publique (distincte des tâches/jalons — récit du projet)
-- ============================================================
create table if not exists public.client_project_timeline_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  event_type text not null default 'update'
    check (event_type in (
      'launch', 'workshop', 'delivery', 'validation', 'milestone', 'meeting',
      'go_live', 'delay', 'decision', 'next_step', 'update'
    )),
  internal_title text not null,
  client_title text,
  client_description text,
  event_date date not null,
  status text not null default 'upcoming' check (status in ('upcoming', 'in_progress', 'done', 'delayed')),
  icon text,
  tone text,
  related_entity_type text,
  related_entity_id uuid,
  publication_status text not null default 'draft' check (publication_status in ('draft', 'published')),
  position double precision not null default 0,
  created_by_user_id uuid references public.profiles(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists client_project_timeline_events_project_idx on public.client_project_timeline_events(project_id, event_date);

alter table public.client_project_timeline_events enable row level security;
create policy "client_project_timeline_events_all_authenticated" on public.client_project_timeline_events
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.client_project_timeline_events
  for each row execute function public.set_updated_at();

-- ============================================================
-- D. Demandes de validation client
-- ============================================================
create table if not exists public.client_project_approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  entity_type text not null check (entity_type in ('document', 'milestone', 'task', 'deliverable', 'decision', 'other')),
  entity_id uuid,
  title text not null,
  description text,
  requested_by_user_id uuid references public.profiles(id) on delete set null,
  due_date date,
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'viewed', 'approved', 'changes_requested', 'refused', 'expired', 'cancelled')),
  version_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists client_project_approvals_project_idx on public.client_project_approvals(project_id);

alter table public.client_project_approvals enable row level security;
create policy "client_project_approvals_all_authenticated" on public.client_project_approvals
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.client_project_approvals
  for each row execute function public.set_updated_at();

create table if not exists public.client_project_approval_responses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  approval_id uuid not null references public.client_project_approvals(id) on delete cascade,
  portal_user_id uuid not null references public.portal_users(id) on delete cascade,
  decision text not null check (decision in ('approved', 'changes_requested')),
  comment text,
  version_reference text,
  created_at timestamptz not null default now()
);

create index if not exists client_project_approval_responses_approval_idx on public.client_project_approval_responses(approval_id);

alter table public.client_project_approval_responses enable row level security;
create policy "client_project_approval_responses_all_authenticated" on public.client_project_approval_responses
  for all to authenticated using (true) with check (true);

-- ============================================================
-- E. Visibilité explicite sur les objets partageables existants
-- ============================================================
alter table public.client_project_tasks add column if not exists client_visibility text not null default 'internal' check (client_visibility in ('internal', 'client'));
alter table public.client_project_tasks add column if not exists publication_status text not null default 'draft' check (publication_status in ('draft', 'published'));
alter table public.client_project_tasks add column if not exists client_title text;
alter table public.client_project_tasks add column if not exists client_description text;
alter table public.client_project_tasks add column if not exists client_status_label text;
alter table public.client_project_tasks add column if not exists client_action_needed text;

alter table public.client_project_milestones add column if not exists client_visibility text not null default 'internal' check (client_visibility in ('internal', 'client'));
alter table public.client_project_milestones add column if not exists publication_status text not null default 'draft' check (publication_status in ('draft', 'published'));
alter table public.client_project_milestones add column if not exists client_title text;
alter table public.client_project_milestones add column if not exists client_description text;

alter table public.client_project_documents add column if not exists client_visibility text not null default 'internal' check (client_visibility in ('internal', 'client'));
alter table public.client_project_documents add column if not exists publication_status text not null default 'draft' check (publication_status in ('draft', 'published'));

-- Commentaires : un commentaire peut désormais être posté par un membre
-- interne (user_id) OU un contact portail (portal_user_id) — jamais les
-- deux. `visibility` par défaut 'internal' : un commentaire interne
-- existant ne devient jamais visible client rétroactivement.
alter table public.client_project_task_comments alter column user_id drop not null;
alter table public.client_project_task_comments add column if not exists portal_user_id uuid references public.portal_users(id) on delete cascade;
alter table public.client_project_task_comments add column if not exists visibility text not null default 'internal' check (visibility in ('internal', 'client'));
alter table public.client_project_task_comments add column if not exists author_type text not null default 'internal_user' check (author_type in ('internal_user', 'portal_user'));
alter table public.client_project_task_comments drop constraint if exists client_project_task_comments_author_check;
alter table public.client_project_task_comments add constraint client_project_task_comments_author_check
  check ((user_id is not null and portal_user_id is null) or (user_id is null and portal_user_id is not null));

-- ============================================================
-- F. Permissions portail (catalogue RBAC existant — migration 0022)
-- ============================================================
insert into public.permissions (key, module, action, scope_type, description, is_sensitive) values
  ('portal.activate', 'client_project', 'portal_activate', 'workspace', 'Activer le portail client d’un projet', true),
  ('portal.configure', 'client_project', 'portal_configure', 'workspace', 'Configurer le contenu et l’apparence du portail', false),
  ('portal.publish', 'client_project', 'portal_publish', 'workspace', 'Publier les modifications visibles par le client', false),
  ('portal.invite', 'client_project', 'portal_invite', 'workspace', 'Inviter un contact client', true),
  ('portal.suspend_access', 'client_project', 'portal_suspend', 'workspace', 'Suspendre l’accès d’un contact client', true),
  ('portal.comments.view', 'client_project', 'portal_comments_view', 'workspace', 'Voir les commentaires clients', false),
  ('portal.comments.reply', 'client_project', 'portal_comments_reply', 'workspace', 'Répondre à un commentaire client', false),
  ('portal.approval.request', 'client_project', 'portal_approval_request', 'workspace', 'Demander une validation client', false),
  ('portal.document.share', 'client_project', 'portal_document_share', 'workspace', 'Partager un document avec le client', false),
  ('portal.stats.view', 'client_project', 'portal_stats_view', 'workspace', 'Voir les statistiques d’accès au portail', false)
on conflict (key) do nothing;

-- Les nouvelles permissions n'existaient pas lors du seed initial des
-- rôles (0022) : on les accorde ici explicitement, avec les mêmes
-- règles par défaut (Propriétaire/Administrateur = tout, Manager =
-- sous-ensemble opérationnel, Membre/Observateur = aucun accès portail
-- par défaut — la gestion du portail reste une action encadrée).
insert into public.workspace_role_permissions (workspace_id, role_id, permission_id, scope)
select wr.workspace_id, wr.id, p.id, 'workspace'
from public.workspace_roles wr
cross join public.permissions p
where wr.role_key in ('owner', 'admin')
  and p.module = 'client_project' and p.action like 'portal_%'
on conflict (role_id, permission_id) do nothing;

insert into public.workspace_role_permissions (workspace_id, role_id, permission_id, scope)
select wr.workspace_id, wr.id, p.id, 'workspace'
from public.workspace_roles wr
join public.permissions p on p.key in (
  'portal.configure', 'portal.publish', 'portal.comments.view', 'portal.comments.reply',
  'portal.approval.request', 'portal.document.share'
)
where wr.role_key = 'manager'
on conflict (role_id, permission_id) do nothing;
