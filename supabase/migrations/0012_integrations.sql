-- ============================================================
-- 0012_integrations.sql
-- Fondations du centre d'intégrations (Paramètres > Connexions) — PHASE 1
-- de ce chantier : modèle de données + catalogue de fournisseurs + stockage
-- sécurisé des secrets. Les flux, synchronisations, journaux détaillés et la
-- vue Carte viennent dans une phase suivante (voir compte rendu).
--
-- integration_providers : catalogue global des logiciels connaissables
--   (lecture seule pour l'app — seule cette migration l'alimente).
-- workspace_integrations : une connexion réelle d'un workspace à un
--   fournisseur (ou personnelle, voir is_personal / owner_user_id).
-- integration_capabilities : capacités découvertes (ex. outils MCP) pour une
--   connexion, avec activation explicite par capacité.
-- integration_secrets : le secret chiffré (jamais en clair), référencé par
--   workspace_integrations.credentials_reference. Chiffrement AES-256-GCM
--   fait côté serveur (voir src/lib/integrations/secrets.ts) avec une clé
--   stockée uniquement en variable d'environnement — ce projet n'a pas de
--   vault externe à ce jour.
-- integration_logs : journal fonctionnel (jamais de secret dedans).
--
-- Remplace `workspace_integrations` / `workspace_integration_actions` créées
-- par la migration 0009 : ce schéma minimal (provider en simple enum texte,
-- pas de capacités, pas de secret structuré) n'a jamais été utilisé par
-- aucun code applicatif (confirmé : aucune ligne, aucune requête ne les
-- référence). On les supprime donc avant de recréer un modèle complet sous
-- le même nom, plutôt que de vivre avec une v1 inerte à côté de la vraie.
-- ============================================================

drop table if exists public.workspace_integration_actions cascade;
drop table if exists public.workspace_integrations cascade;

create table public.integration_providers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  logo_url text,
  description text not null default '',
  category text not null check (category in (
    'ia', 'crm', 'reunions', 'communication', 'finance', 'marketing',
    'fichiers', 'calendrier', 'facturation', 'donnees_entreprise', 'developpement'
  )),
  connection_type text not null check (connection_type in ('mcp', 'api', 'oauth', 'api_key', 'webhook')),
  is_available boolean not null default false,
  is_beta boolean not null default false,
  documentation_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.integration_providers enable row level security;
-- Catalogue global, lecture seule pour tout utilisateur authentifié — pas de
-- policy d'écriture : seule cette migration (ou une future, via le rôle
-- propriétaire de la base) l'alimente.
create policy "integration_providers_read_authenticated" on public.integration_providers
  for select to authenticated using (true);

create trigger set_updated_at before update on public.integration_providers
  for each row execute function public.set_updated_at();

-- ---------- connexions réelles d'un workspace ----------
create table public.workspace_integrations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider_id uuid not null references public.integration_providers(id) on delete restrict,
  name text not null,
  status text not null default 'not_configured' check (status in (
    'not_configured', 'configuring', 'connected', 'syncing', 'connected_warning',
    'error', 'auth_expired', 'insufficient_permissions', 'disabled', 'disconnected', 'deleting'
  )),
  connection_type text not null check (connection_type in ('mcp', 'api', 'oauth', 'api_key', 'webhook')),
  auth_type text not null default 'none' check (auth_type in (
    'none', 'api_key', 'bearer', 'oauth', 'basic', 'custom'
  )),
  -- Connexion personnelle (is_personal = true, owner_user_id renseigné) vs
  -- connexion du workspace partagée par l'équipe (section 28) — jamais les
  -- deux en même temps.
  is_personal boolean not null default false,
  owner_user_id uuid references public.profiles(id) on delete set null,
  credentials_reference uuid,
  external_account_id text,
  external_account_name text,
  server_url text,
  configuration jsonb not null default '{}'::jsonb,
  last_connected_at timestamptz,
  last_checked_at timestamptz,
  last_sync_at timestamptz,
  last_error_at timestamptz,
  last_error_code text,
  last_error_message text,
  created_by_user_id uuid references public.profiles(id) on delete set null,
  updated_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,

  constraint chk_personal_owner check (
    (is_personal = false and owner_user_id is null) or
    (is_personal = true and owner_user_id is not null)
  )
);

create index idx_workspace_integrations_workspace on public.workspace_integrations(workspace_id);
create index idx_workspace_integrations_provider on public.workspace_integrations(provider_id);

alter table public.workspace_integrations enable row level security;
create policy "workspace_integrations_all_authenticated" on public.workspace_integrations
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.workspace_integrations
  for each row execute function public.set_updated_at();

-- ---------- secret chiffré, jamais en clair, jamais renvoyé au client ----------
create table public.integration_secrets (
  id uuid primary key default gen_random_uuid(),
  workspace_integration_id uuid not null unique references public.workspace_integrations(id) on delete cascade,
  encrypted_value text not null,
  iv text not null,
  auth_tag text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.integration_secrets enable row level security;
-- Comme le reste de l'app (pas de rôle service côté serveur disponible ici),
-- l'isolation réelle vient du code applicatif : cette table n'est JAMAIS
-- sélectionnée par une query utilisée pour du rendu, seulement déchiffrée en
-- mémoire, côté serveur, dans la seule action qui en a besoin (test de
-- connexion). Le contenu reste chiffré même dans cette table.
create policy "integration_secrets_all_authenticated" on public.integration_secrets
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.integration_secrets
  for each row execute function public.set_updated_at();

-- ---------- capacités découvertes (ex. outils MCP) ----------
create table public.integration_capabilities (
  id uuid primary key default gen_random_uuid(),
  workspace_integration_id uuid not null references public.workspace_integrations(id) on delete cascade,
  capability_key text not null,
  name text not null,
  description text,
  direction text not null default 'in' check (direction in ('in', 'out', 'bidirectional')),
  is_enabled boolean not null default false,
  is_sensitive boolean not null default false,
  input_schema jsonb,
  output_schema jsonb,
  discovered_at timestamptz not null default now(),

  unique (workspace_integration_id, capability_key)
);

create index idx_integration_capabilities_integration on public.integration_capabilities(workspace_integration_id);

alter table public.integration_capabilities enable row level security;
create policy "integration_capabilities_all_authenticated" on public.integration_capabilities
  for all to authenticated using (true) with check (true);

-- ---------- journal fonctionnel (jamais de secret dedans) ----------
create table public.integration_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  workspace_integration_id uuid references public.workspace_integrations(id) on delete cascade,
  level text not null default 'info' check (level in ('info', 'warning', 'error')),
  event_type text not null,
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index idx_integration_logs_workspace on public.integration_logs(workspace_id, created_at desc);
create index idx_integration_logs_integration on public.integration_logs(workspace_integration_id, created_at desc);

alter table public.integration_logs enable row level security;
create policy "integration_logs_all_authenticated" on public.integration_logs
  for all to authenticated using (true) with check (true);

-- ============================================================
-- Catalogue initial — is_available reflète UNIQUEMENT l'existence d'un
-- adaptateur réel dans le code. Seul le générique MCP est fonctionnel dans
-- cette première tranche ; les autres apparaissent en "Bientôt disponible"
-- tant qu'aucun adaptateur dédié n'est écrit (voir section 36 : ne jamais
-- prétendre qu'un logiciel est compatible sans adaptateur réel).
-- ============================================================
insert into public.integration_providers (name, slug, description, category, connection_type, is_available, is_beta, documentation_url) values
  ('Claude', 'claude', 'Assistant IA Anthropic, connectable via un serveur MCP.', 'ia', 'mcp', true, false, 'https://docs.claude.com'),
  ('Fireflies', 'fireflies', 'Transcription et résumés de réunions.', 'reunions', 'mcp', true, false, null),
  ('Serveur MCP personnalisé', 'mcp-custom', 'Tout serveur MCP compatible avec une URL et une méthode d''authentification standard.', 'developpement', 'mcp', true, false, null),
  ('Qonto', 'qonto', 'Banque et facturation pour les entreprises.', 'finance', 'api', false, false, null),
  ('Ubersuggest', 'ubersuggest', 'Recherche de mots-clés et données SEO.', 'marketing', 'api', false, false, null),
  ('Google Calendar', 'google-calendar', 'Calendrier et événements.', 'calendrier', 'oauth', false, false, null),
  ('Gmail', 'gmail', 'Messagerie e-mail.', 'communication', 'oauth', false, false, null),
  ('Slack', 'slack', 'Messagerie d''équipe.', 'communication', 'oauth', false, false, null),
  ('Pipedrive', 'pipedrive', 'CRM commercial.', 'crm', 'api', false, false, null),
  ('HubSpot', 'hubspot', 'CRM et marketing.', 'crm', 'oauth', false, false, null),
  ('Notion', 'notion', 'Documentation et bases de connaissances.', 'fichiers', 'oauth', false, false, null),
  ('Google Drive', 'google-drive', 'Stockage de fichiers.', 'fichiers', 'oauth', false, false, null),
  ('Pappers', 'pappers', 'Données légales d''entreprises françaises.', 'donnees_entreprise', 'api_key', false, false, null),
  ('Stripe', 'stripe', 'Paiements et facturation.', 'facturation', 'api', false, false, null)
on conflict (slug) do nothing;
