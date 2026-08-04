-- ============================================================
-- 0013_api_integrations.sql
-- Retire toute la logique MCP posée par la migration 0012 et la remplace par
-- une architecture d'intégrations API générique (OAuth2, clé API, bearer
-- token, basic auth, identifiants personnalisés). Conserve : fournisseurs,
-- connexions existantes, journaux, statuts, dates, utilisateurs créateurs.
-- Transforme : connection_type -> auth_type réel, supprime les champs
-- propres au protocole MCP (server_url, schémas d'outils).
--
-- Toute connexion déjà créée en MCP ('mcp-custom' ou un serveur MCP saisi
-- par l'utilisateur) ne peut pas être migrée automatiquement vers une vraie
-- API : elle est marquée "Reconfiguration requise" (status = 'not_configured'
-- + last_error_message explicite), jamais supprimée silencieusement.
-- ============================================================

-- ---------- integration_providers : connection_type -> auth_type réel ----------
alter table public.integration_providers add column if not exists auth_type text;
alter table public.integration_providers add column if not exists base_api_url text;
alter table public.integration_providers add column if not exists supports_webhooks boolean not null default false;
alter table public.integration_providers add column if not exists supports_oauth boolean not null default false;

-- Mappage des anciennes valeurs connection_type vers un auth_type réel, par
-- fournisseur connu (le générique 'mcp'/'api' ne veut rien dire en soi).
update public.integration_providers set auth_type = 'api_key', base_api_url = 'https://api.pappers.fr/v2' where slug = 'pappers';
update public.integration_providers set auth_type = 'api_key', base_api_url = 'https://api.qonto.com/v2' where slug = 'qonto';
update public.integration_providers set auth_type = 'api_key', base_api_url = 'https://api.ubersuggest.com' where slug = 'ubersuggest';
update public.integration_providers set auth_type = 'api_key', base_api_url = 'https://api.anthropic.com' where slug = 'claude';
update public.integration_providers set auth_type = 'api_key', base_api_url = 'https://api.fireflies.ai/graphql' where slug = 'fireflies';
update public.integration_providers set auth_type = 'oauth2', supports_oauth = true, base_api_url = 'https://www.googleapis.com/calendar/v3' where slug = 'google-calendar';
update public.integration_providers set auth_type = 'oauth2', supports_oauth = true, base_api_url = 'https://gmail.googleapis.com' where slug = 'gmail';
update public.integration_providers set auth_type = 'oauth2', supports_oauth = true, base_api_url = 'https://slack.com/api' where slug = 'slack';
update public.integration_providers set auth_type = 'api_key', base_api_url = 'https://api.pipedrive.com/v1' where slug = 'pipedrive';
update public.integration_providers set auth_type = 'oauth2', supports_oauth = true, base_api_url = 'https://api.hubapi.com' where slug = 'hubspot';
update public.integration_providers set auth_type = 'oauth2', supports_oauth = true, base_api_url = 'https://api.notion.com/v1' where slug = 'notion';
update public.integration_providers set auth_type = 'oauth2', supports_oauth = true, base_api_url = 'https://www.googleapis.com/drive/v3' where slug = 'google-drive';
update public.integration_providers set auth_type = 'api_key', supports_webhooks = true, base_api_url = 'https://api.stripe.com/v1' where slug = 'stripe';

-- Le fournisseur générique "Serveur MCP personnalisé" n'a plus de sens dans
-- une architecture API — supprimé (aucune connexion réelle n'a pu s'y
-- rattacher puisqu'aucune n'existait avant cette migration).
delete from public.integration_providers where slug = 'mcp-custom';

alter table public.integration_providers alter column auth_type set not null;
alter table public.integration_providers add constraint chk_provider_auth_type check (
  auth_type in ('oauth2', 'api_key', 'bearer_token', 'basic_auth', 'custom_credentials')
);

alter table public.integration_providers drop column if exists connection_type;

-- ---------- workspace_integrations : retrait des champs MCP ----------
do $$
begin
  -- Toute connexion existante en MCP ne peut pas être migrée automatiquement
  -- (aucun serveur MCP ne devient une vraie API) : marquée pour reconfiguration.
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'workspace_integrations' and column_name = 'connection_type'
  ) then
    update public.workspace_integrations
    set status = 'not_configured',
        last_error_message = 'Connexion basée sur un ancien serveur MCP — reconfiguration manuelle requise avec une méthode d''authentification API réelle.',
        last_error_at = now()
    where connection_type = 'mcp';
  end if;
end $$;

alter table public.workspace_integrations drop column if exists server_url;
alter table public.workspace_integrations drop column if exists connection_type;
alter table public.workspace_integrations add column if not exists scopes text[] not null default '{}';

alter table public.workspace_integrations drop constraint if exists workspace_integrations_auth_type_check;
alter table public.workspace_integrations add constraint workspace_integrations_auth_type_check check (
  auth_type in ('none', 'oauth2', 'api_key', 'bearer_token', 'basic_auth', 'custom_credentials')
);

-- ---------- integration_capabilities : retrait des schémas d'outils MCP ----------
alter table public.integration_capabilities drop column if exists input_schema;
alter table public.integration_capabilities drop column if exists output_schema;
alter table public.integration_capabilities add column if not exists required_scopes text[] not null default '{}';
alter table public.integration_capabilities add column if not exists configuration jsonb not null default '{}'::jsonb;

-- ---------- état CSRF pour le parcours OAuth (section 6) ----------
create table if not exists public.integration_oauth_states (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider_id uuid not null references public.integration_providers(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  state text not null unique,
  redirect_after text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '15 minutes')
);

create index if not exists idx_integration_oauth_states_state on public.integration_oauth_states(state);

alter table public.integration_oauth_states enable row level security;
create policy "integration_oauth_states_all_authenticated" on public.integration_oauth_states
  for all to authenticated using (true) with check (true);
