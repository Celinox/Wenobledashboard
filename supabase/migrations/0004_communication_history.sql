-- ============================================================
-- 0004_communication_history.sql
-- Wenoble Outils — Historique de communication centralisé
-- (e-mails, réunions Fireflies) + adresses e-mail secondaires des prospects.
-- Prépare la structure pour de futures intégrations réelles (aucune connexion
-- externe n'est faite ici) et insère quelques données de démonstration.
-- À exécuter dans le SQL Editor du dashboard Supabase, APRÈS 0001, 0002, 0003.
-- ============================================================

-- ---------- adresses e-mail secondaires d'un prospect ----------
create table public.prospect_emails (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid not null references public.prospects(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  unique (prospect_id, email)
);

-- ---------- e-mails ----------
create table public.communication_emails (
  id uuid primary key default gen_random_uuid(),

  -- préparation intégrations futures
  source text not null default 'email',
  external_id text,
  sync_status text not null default 'synced'
    check (sync_status in ('synced', 'syncing', 'error', 'deleted_in_source', 'needs_review')),
  connected_account text,
  synced_at timestamptz,
  source_updated_at timestamptz,

  -- contenu
  direction text not null check (direction in ('inbound', 'outbound')),
  from_name text,
  from_address text not null,
  to_addresses text[] not null default '{}',
  cc_addresses text[] not null default '{}',
  subject text not null,
  preview text,
  body text,
  has_attachments boolean not null default false,
  attachments jsonb not null default '[]'::jsonb,
  thread_id text,
  sent_at timestamptz not null,

  -- association
  prospect_id uuid not null references public.prospects(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete set null,
  deal_association_status text
    check (deal_association_status in ('auto', 'manual', 'unconfirmed')),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, external_id)
);
create index idx_comm_emails_prospect on public.communication_emails(prospect_id, sent_at desc);
create index idx_comm_emails_deal on public.communication_emails(deal_id);
create index idx_comm_emails_thread on public.communication_emails(thread_id);
create trigger set_updated_at
  before update on public.communication_emails for each row execute function public.set_updated_at();

-- ---------- réunions / appels Fireflies ----------
create table public.communication_meetings (
  id uuid primary key default gen_random_uuid(),

  -- préparation intégrations futures
  source text not null default 'fireflies',
  external_id text,
  sync_status text not null default 'synced'
    check (sync_status in ('synced', 'syncing', 'error', 'deleted_in_source', 'needs_review')),
  connected_account text,
  synced_at timestamptz,
  source_updated_at timestamptz,

  -- contenu
  title text not null,
  meeting_date timestamptz not null,
  duration_minutes integer,
  organizer_name text,
  participants jsonb not null default '[]'::jsonb,
  summary text,
  key_points text[] not null default '{}',
  decisions text[] not null default '{}',
  action_items jsonb not null default '[]'::jsonb,
  transcript_url text,
  recording_url text,

  -- association
  prospect_id uuid not null references public.prospects(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete set null,
  deal_association_status text
    check (deal_association_status in ('auto', 'manual', 'unconfirmed')),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, external_id)
);
create index idx_comm_meetings_prospect on public.communication_meetings(prospect_id, meeting_date desc);
create index idx_comm_meetings_deal on public.communication_meetings(deal_id);
create trigger set_updated_at
  before update on public.communication_meetings for each row execute function public.set_updated_at();

-- ============================================================
-- RLS : mêmes règles que le reste du CRM (outil interne partagé)
-- ============================================================
alter table public.prospect_emails enable row level security;
alter table public.communication_emails enable row level security;
alter table public.communication_meetings enable row level security;

create policy "prospect_emails_all_authenticated" on public.prospect_emails
  for all to authenticated using (true) with check (true);
create policy "communication_emails_all_authenticated" on public.communication_emails
  for all to authenticated using (true) with check (true);
create policy "communication_meetings_all_authenticated" on public.communication_meetings
  for all to authenticated using (true) with check (true);

-- ============================================================
-- Données de démonstration — attachées au premier prospect trouvé
-- (et à sa première affaire ouverte, si elle existe). Clairement
-- identifiables via external_id préfixé "demo-".
-- ============================================================
do $$
declare
  demo_prospect_id uuid;
  demo_deal_id uuid;
  demo_owner_email text;
begin
  select id into demo_prospect_id from public.prospects order by created_at asc limit 1;
  if demo_prospect_id is null then
    return;
  end if;

  select id into demo_deal_id from public.deals where prospect_id = demo_prospect_id limit 1;

  -- e-mail reçu
  insert into public.communication_emails
    (external_id, direction, from_name, from_address, to_addresses, subject, preview, body,
     has_attachments, attachments, thread_id, sent_at, prospect_id, deal_id, deal_association_status)
  values
    ('demo-email-1', 'inbound', 'Julie Martin', 'julie.martin@acme.fr', array['contact@wenoble.fr'],
     'Question sur votre offre', 'Bonjour, pourriez-vous me préciser les délais de mise en place...',
     'Bonjour,' || chr(10) || chr(10) || 'Pourriez-vous me préciser les délais de mise en place de votre accompagnement ? Nous aimerions démarrer avant la fin du trimestre.' || chr(10) || chr(10) || 'Cordialement,' || chr(10) || 'Julie Martin',
     false, '[]'::jsonb, 'demo-thread-1', now() - interval '4 days', demo_prospect_id, demo_deal_id,
     case when demo_deal_id is not null then 'auto' else null end)
  on conflict (source, external_id) do nothing;

  -- e-mail envoyé (réponse, même fil)
  insert into public.communication_emails
    (external_id, direction, from_name, from_address, to_addresses, cc_addresses, subject, preview, body,
     has_attachments, attachments, thread_id, sent_at, prospect_id, deal_id, deal_association_status)
  values
    ('demo-email-2', 'outbound', 'Wenoble', 'contact@wenoble.fr', array['julie.martin@acme.fr'], array[]::text[],
     'Re : Question sur votre offre', 'Bonjour Julie, la mise en place prend généralement 2 à 3 semaines...',
     'Bonjour Julie,' || chr(10) || chr(10) || 'La mise en place prend généralement 2 à 3 semaines après signature. Nous pouvons tout à fait viser un démarrage avant la fin du trimestre.' || chr(10) || chr(10) || 'Bien à vous,' || chr(10) || 'L''équipe Wenoble',
     true, '[{"name":"proposition-commerciale.pdf","size":248310,"type":"application/pdf"}]'::jsonb,
     'demo-thread-1', now() - interval '3 days 20 hours', demo_prospect_id, demo_deal_id,
     case when demo_deal_id is not null then 'auto' else null end)
  on conflict (source, external_id) do nothing;

  -- troisième message du même fil (conversation à plusieurs réponses)
  insert into public.communication_emails
    (external_id, direction, from_name, from_address, to_addresses, subject, preview, body,
     has_attachments, attachments, thread_id, sent_at, prospect_id, deal_id, deal_association_status)
  values
    ('demo-email-3', 'inbound', 'Julie Martin', 'julie.martin@acme.fr', array['contact@wenoble.fr'],
     'Re : Question sur votre offre', 'Merci beaucoup, c''est parfait. Je transmets en interne...',
     'Merci beaucoup, c''est parfait. Je transmets en interne pour validation et reviens vers vous rapidement.' || chr(10) || chr(10) || 'Julie',
     false, '[]'::jsonb, 'demo-thread-1', now() - interval '3 days 18 hours', demo_prospect_id, demo_deal_id,
     case when demo_deal_id is not null then 'auto' else null end)
  on conflict (source, external_id) do nothing;

  -- e-mail isolé, lié uniquement au prospect (aucune affaire identifiable)
  insert into public.communication_emails
    (external_id, direction, from_name, from_address, to_addresses, subject, preview, body,
     has_attachments, attachments, thread_id, sent_at, prospect_id, deal_id, deal_association_status)
  values
    ('demo-email-4', 'inbound', 'Julie Martin', 'julie.martin@acme.fr', array['contact@wenoble.fr'],
     'Newsletter', 'Merci pour votre newsletter du mois dernier, très intéressante...',
     'Merci pour votre newsletter du mois dernier, très intéressante.',
     false, '[]'::jsonb, 'demo-thread-2', now() - interval '12 days', demo_prospect_id, null, null)
  on conflict (source, external_id) do nothing;

  -- réunion Fireflies avec résumé, décisions et actions
  insert into public.communication_meetings
    (external_id, title, meeting_date, duration_minutes, organizer_name, participants,
     summary, key_points, decisions, action_items, transcript_url, recording_url,
     prospect_id, deal_id, deal_association_status)
  values
    ('demo-meeting-1', 'Appel de découverte — Acme SAS', now() - interval '2 days', 32,
     'Célien Boillot',
     '[{"name":"Julie Martin","email":"julie.martin@acme.fr"},{"name":"Célien Boillot","email":"celien.boillot@wenoble.fr"}]'::jsonb,
     'Échange de découverte avec Julie Martin autour des besoins d''acquisition digitale d''Acme SAS. Budget confirmé, périmètre à affiner.',
     array['Contexte et objectifs d''Acme SAS', 'Budget disponible pour le trimestre', 'Délais de mise en place souhaités'],
     array['Démarrage visé avant la fin du trimestre', 'Proposition à envoyer sous 48h'],
     '[{"title":"Envoyer la proposition commerciale","assignee":"Célien Boillot","dueDate":null},{"title":"Planifier un point de suivi","assignee":"Célien Boillot","dueDate":null}]'::jsonb,
     null, null, demo_prospect_id, demo_deal_id,
     case when demo_deal_id is not null then 'auto' else null end)
  on conflict (source, external_id) do nothing;

  -- réunion dont l'association à l'affaire doit être confirmée (plusieurs affaires possibles)
  insert into public.communication_meetings
    (external_id, title, meeting_date, duration_minutes, organizer_name, participants,
     summary, key_points, decisions, action_items, transcript_url, recording_url,
     prospect_id, deal_id, deal_association_status)
  values
    ('demo-meeting-2', 'Point rapide — Acme SAS', now() - interval '9 days', 14,
     'Julie Martin',
     '[{"name":"Julie Martin","email":"julie.martin@acme.fr"},{"name":"Célien Boillot","email":"celien.boillot@wenoble.fr"}]'::jsonb,
     'Point rapide de suivi, sujet précis non déterminé automatiquement.',
     array['Suivi général'],
     array[]::text[],
     '[]'::jsonb,
     null, null, demo_prospect_id, null, 'unconfirmed')
  on conflict (source, external_id) do nothing;
end $$;
