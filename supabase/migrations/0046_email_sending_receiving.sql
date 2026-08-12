-- ============================================================
-- 0046_email_sending_receiving.sql
-- Chantier E-mail — Phase 2+3 : envoi réel, réception réelle (webhook
-- Resend `email.received`), threads, modèles.
--
-- `communication_emails.prospect_id` passe nullable : un e-mail entrant réel
-- dont l'expéditeur ne correspond à aucun prospect existant doit être
-- conservé (jamais de prospect fabriqué, jamais de donnée perdue) — la
-- contrainte NOT NULL héritée de la migration 0004 (conçue avant toute
-- réception réelle) l'interdisait.
-- ============================================================

alter table public.communication_emails alter column prospect_id drop not null;

-- `workspace_id` devient une colonne directe (au lieu d'être dérivée
-- uniquement via prospect_id) : avec prospect_id désormais nullable (e-mail
-- entrant sans correspondance CRM), l'isolation multi-workspace ne peut
-- plus reposer sur un join qui peut être absent — un e-mail non rattaché
-- doit quand même rester strictement scopé à son workspace.
alter table public.communication_emails add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
update public.communication_emails ce
  set workspace_id = p.workspace_id
  from public.prospects p
  where ce.prospect_id = p.id and ce.workspace_id is null;
alter table public.communication_emails alter column workspace_id set not null;
create index if not exists idx_comm_emails_workspace on public.communication_emails(workspace_id);

-- En-tête RFC822 Message-ID, posé par Wenoble à l'envoi et lu à la
-- réception (via In-Reply-To/References) — seule façon fiable de regrouper
-- une réponse dans le thread existant, Resend ne gérant aucune notion de
-- conversation lui-même.
alter table public.communication_emails add column if not exists message_id text;
create index if not exists idx_comm_emails_message_id on public.communication_emails(message_id);

-- ---------- modèles d'e-mails ----------
create table public.email_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  subject text not null,
  body text not null,
  created_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_email_templates_workspace on public.email_templates(workspace_id);
create trigger set_updated_at
  before update on public.email_templates for each row execute function public.set_updated_at();

alter table public.email_templates enable row level security;
create policy "email_templates_all_authenticated" on public.email_templates
  for all to authenticated using (true) with check (true);
