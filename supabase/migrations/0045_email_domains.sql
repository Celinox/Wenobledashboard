-- ============================================================
-- 0045_email_domains.sql
-- Chantier E-mail — Phase 1 : domaine / DNS / connexion Resend.
--
-- Distinction explicite domaine (email_domains) vs boîte d'envoi
-- (email_senders) : le DNS authentifie un domaine, il ne donne jamais accès
-- au contenu d'une boîte. La vérification DNS n'est jamais simulée : elle
-- passe systématiquement par l'API Resend (voir ResendEmailAdapter côté
-- application), ce fichier ne fait que stocker le résultat réel retourné.
--
-- Réutilise le socle d'intégrations existant (0012/0013 : integration_
-- providers, workspace_integrations, integration_secrets, integration_logs)
-- plutôt que de créer un second système de connexion.
-- ============================================================

insert into public.integration_providers (name, slug, description, category, auth_type, base_api_url, supports_webhooks, supports_oauth, is_available, is_beta, documentation_url)
values ('Resend', 'resend', 'Envoi et vérification de domaine e-mail.', 'communication', 'api_key', 'https://api.resend.com', true, false, true, false, 'https://resend.com/docs')
on conflict (slug) do update set
  auth_type = excluded.auth_type,
  base_api_url = excluded.base_api_url,
  supports_webhooks = excluded.supports_webhooks,
  is_available = excluded.is_available;

-- ---------- domaines e-mail ----------
create table public.email_domains (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  workspace_integration_id uuid not null references public.workspace_integrations(id) on delete cascade,

  domain text not null,
  provider_domain_id text,
  region text,

  status text not null default 'pending' check (status in ('pending', 'verified', 'failed')),
  -- Enregistrements DNS réels tels que retournés par Resend :
  -- [{ type, name, value, status, ttl, priority }]. Jamais construits à la
  -- main côté application — reflet exact de la réponse API.
  dns_records jsonb not null default '[]'::jsonb,

  last_checked_at timestamptz,
  last_check_error text,
  verified_at timestamptz,

  created_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (workspace_id, domain)
);
create index idx_email_domains_workspace on public.email_domains(workspace_id);
create index idx_email_domains_integration on public.email_domains(workspace_integration_id);
create trigger set_updated_at
  before update on public.email_domains for each row execute function public.set_updated_at();

-- ---------- boîtes d'envoi (adresse != domaine) ----------
create table public.email_senders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email_domain_id uuid not null references public.email_domains(id) on delete cascade,

  local_part text not null,
  display_name text,
  is_default boolean not null default false,

  created_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),

  unique (email_domain_id, local_part)
);
create index idx_email_senders_workspace on public.email_senders(workspace_id);
create index idx_email_senders_domain on public.email_senders(email_domain_id);

-- Une seule adresse par défaut par domaine.
create unique index idx_email_senders_one_default_per_domain
  on public.email_senders(email_domain_id)
  where is_default;

-- ============================================================
-- RLS : même convention que le reste du projet — isolation réelle assurée
-- en code applicatif via requireActiveWorkspace() + filtres workspace_id
-- explicites (cf. audit du socle d'intégrations existant).
-- ============================================================
alter table public.email_domains enable row level security;
alter table public.email_senders enable row level security;

create policy "email_domains_all_authenticated" on public.email_domains
  for all to authenticated using (true) with check (true);
create policy "email_senders_all_authenticated" on public.email_senders
  for all to authenticated using (true) with check (true);
