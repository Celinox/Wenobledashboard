-- ============================================================
-- 0055_audit_logs.sql
-- Audit Log universel — une seule table transverse à tout Wenoble, jamais un
-- système par module. Distincte de `permission_audit_logs` (0022), qui reste
-- en place telle quelle (alimente la page Paramètres > Journal d'audit
-- existante) — sa consolidation dans cette nouvelle table est un chantier
-- ultérieur, pas fait ici pour ne rien casser côté existant.
--
-- Comme le reste du projet (aucune clé service_role disponible), toute
-- écriture passe par le client authentifié de l'acteur — la garantie
-- d'immuabilité vient donc du schéma RLS ci-dessous (aucune policy
-- UPDATE/DELETE = refus par défaut pour authenticated), pas d'un rôle
-- serveur privilégié.
-- ============================================================

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,

  -- Qui a fait l'action — jamais supposé "un User" (cf. §7 du brief).
  actor_type text not null check (actor_type in ('user', 'client', 'system', 'automation', 'integration')),
  actor_user_id uuid references public.profiles(id) on delete set null,
  actor_portal_user_id uuid references public.portal_users(id) on delete set null,
  -- Nom lisible au moment de l'action — pour les acteurs non-humains
  -- (Qonto, Fireflies, automation) qui n'ont pas de ligne profiles/portal_users,
  -- et pour garder un journal compréhensible si l'utilisateur est supprimé plus tard.
  actor_label text,

  -- Convention module.entity.action (§55) — jamais une phrase française en base (§57).
  action text not null,
  module text not null,

  entity_type text,
  entity_id uuid,
  -- Conservé même si l'objet est ensuite supprimé/renommé (§33).
  entity_label text,

  -- Tableau [{field, old_value, new_value}] — un seul événement pour
  -- plusieurs champs modifiés en une sauvegarde (§10), jamais une ligne par champ.
  changes jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,

  source text not null check (source in ('web', 'mobile', 'api', 'automation', 'fireflies', 'qonto', 'google', 'system', 'import')),
  ip_address inet,
  user_agent text,

  -- Corrélation multi-événements d'une même opération logique (§34/35).
  request_id uuid,
  parent_event_id uuid references public.audit_logs(id) on delete set null,

  created_at timestamptz not null default now(),

  constraint audit_logs_actor_matches_type check (
    (actor_type = 'user' and actor_user_id is not null)
    or (actor_type = 'client' and actor_portal_user_id is not null)
    or (actor_type in ('system', 'automation', 'integration'))
  )
);

create index idx_audit_logs_workspace_created on public.audit_logs(workspace_id, created_at desc);
create index idx_audit_logs_workspace_actor on public.audit_logs(workspace_id, actor_user_id, created_at desc);
create index idx_audit_logs_workspace_entity on public.audit_logs(workspace_id, entity_type, entity_id);
create index idx_audit_logs_workspace_action on public.audit_logs(workspace_id, action, created_at desc);
create index idx_audit_logs_request on public.audit_logs(request_id) where request_id is not null;

alter table public.audit_logs enable row level security;

-- Lecture : filtrage fin (permissions audit.view/view_sensitive, respect des
-- permissions déjà en vigueur sur chaque module, cf. §42/43) appliqué
-- côté serveur dans src/lib/audit/queries.ts — jamais dans le composant React,
-- même pattern que le reste du projet (RLS permissive, sécurité applicative).
create policy "audit_logs_select_authenticated" on public.audit_logs
  for select to authenticated using (true);

-- Écriture : uniquement INSERT, jamais UPDATE ni DELETE (§38/39/78) — aucune
-- policy pour ces deux commandes = refus par défaut pour authenticated,
-- y compris pour un Owner. C'est la seule vraie garantie d'immuabilité
-- possible sans clé service_role.
create policy "audit_logs_insert_authenticated" on public.audit_logs
  for insert to authenticated with check (true);

-- ============================================================
-- Permissions RBAC — même convention module.action que le reste (cf. 0052).
-- ============================================================
insert into public.permissions (key, module, action, scope_type, description, is_sensitive) values
  ('audit.view', 'audit', 'view', 'workspace', 'Voir le journal d''activité du workspace', false),
  ('audit.view_sensitive', 'audit', 'view_sensitive', 'workspace', 'Voir les détails techniques sensibles (IP, user agent, request ID)', true),
  ('audit.export', 'audit', 'export', 'workspace', 'Exporter le journal d''activité', true)
on conflict (key) do nothing;

-- Fondations : accès large (view) pour owner/admin/manager/member — le
-- filtrage par objet accessible (§42, "member = historique des objets
-- auxquels il a accès") reste à affiner plus tard, cf. rapport final.
-- view_sensitive/export réservés à owner/admin.
insert into public.workspace_role_permissions (workspace_id, role_id, permission_id, scope)
select wr.workspace_id, wr.id, p.id, 'workspace'
from public.workspace_roles wr
cross join public.permissions p
where wr.role_key in ('owner', 'admin', 'manager', 'member')
  and p.key = 'audit.view'
on conflict (role_id, permission_id) do nothing;

insert into public.workspace_role_permissions (workspace_id, role_id, permission_id, scope)
select wr.workspace_id, wr.id, p.id, 'workspace'
from public.workspace_roles wr
cross join public.permissions p
where wr.role_key in ('owner', 'admin')
  and p.key in ('audit.view_sensitive', 'audit.export')
on conflict (role_id, permission_id) do nothing;
