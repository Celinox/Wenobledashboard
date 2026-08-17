-- ============================================================
-- 0052_support_tickets.sql
-- Nouveau module Support & Tickets Clients (Phase D1) — un seul ticket en
-- base (support_tickets), deux vues selon le lecteur (portail vs interne).
-- Comme le reste du projet (aucune clé service_role disponible), les RLS
-- restent permissives "to authenticated" pour les tables métier : la
-- séparation réponse-client / note-interne et le filtrage de visibilité
-- sont appliqués côté serveur (src/lib/tickets/queries.ts), jamais dans le
-- composant React. Seul le stockage de fichiers a des policies RLS
-- réellement restrictives (comme client-project-files), car c'est la seule
-- surface où une URL peut fuiter si la policy est permissive.
-- ============================================================

-- ============================================================
-- A. Ticket — source de vérité unique
-- ============================================================
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  number integer not null,

  client_project_id uuid references public.client_projects(id) on delete set null,
  company_prospect_id uuid references public.prospects(id) on delete set null,
  requester_portal_user_id uuid references public.portal_users(id) on delete set null,

  subject text not null,
  description text not null,
  type text not null default 'demande' check (type in ('demande', 'modification', 'bug', 'question', 'incident', 'autre')),

  -- Visibilité "qui d'autre chez ce client peut voir ce ticket" — jamais déduite, toujours explicite à la création.
  visibility_scope text not null default 'personal' check (visibility_scope in ('personal', 'organization')),

  -- Deux priorités distinctes, jamais fusionnées (le ressenti client ne détermine pas la priorité réelle).
  priority_client text check (priority_client in ('normale', 'importante', 'urgente')),
  priority_internal text not null default 'normale' check (priority_internal in ('faible', 'normale', 'haute', 'urgente')),

  -- Pipeline interne à 9 statuts — jamais montrée telle quelle au client (cf. support_ticket_client_status()).
  internal_status text not null default 'nouveau' check (internal_status in (
    'nouveau', 'a_qualifier', 'planifie', 'en_cours', 'bloque', 'en_attente_client', 'a_verifier', 'termine', 'ferme'
  )),

  assignee_user_id uuid references public.profiles(id) on delete set null,

  first_response_at timestamptz,
  resolved_at timestamptz,
  closed_at timestamptz,
  reopened_at timestamptz,

  client_last_read_at timestamptz,
  wenoble_last_read_at timestamptz,

  created_by_portal_user_id uuid references public.portal_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (workspace_id, number)
);

create index idx_support_tickets_workspace on public.support_tickets(workspace_id, created_at desc);
create index idx_support_tickets_assignee on public.support_tickets(assignee_user_id) where assignee_user_id is not null;
create index idx_support_tickets_requester on public.support_tickets(requester_portal_user_id);
create index idx_support_tickets_project on public.support_tickets(client_project_id) where client_project_id is not null;
create index idx_support_tickets_company on public.support_tickets(company_prospect_id) where company_prospect_id is not null;

alter table public.support_tickets enable row level security;
create policy "support_tickets_all_authenticated" on public.support_tickets
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.support_tickets
  for each row execute function public.set_updated_at();

-- Numérotation séquentielle par workspace — une séquence Postgres partagée
-- (jamais un max(number)+1 applicatif, sujet aux collisions en création
-- concurrente) puis une fonction qui la décale par workspace via une table
-- de compteur dédiée (une séquence globale ne garantit pas un numéro "1"
-- par workspace ; ce petit tableau de compteurs le fait, avec un verrou de
-- ligne qui sérialise proprement les créations concurrentes du même workspace).
create table public.support_ticket_counters (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  last_number integer not null default 0
);
alter table public.support_ticket_counters enable row level security;
create policy "support_ticket_counters_all_authenticated" on public.support_ticket_counters
  for all to authenticated using (true) with check (true);

create or replace function public.next_support_ticket_number(p_workspace_id uuid)
returns integer
language plpgsql
as $$
declare
  v_number integer;
begin
  insert into public.support_ticket_counters (workspace_id, last_number)
  values (p_workspace_id, 0)
  on conflict (workspace_id) do nothing;

  update public.support_ticket_counters
    set last_number = last_number + 1
    where workspace_id = p_workspace_id
    returning last_number into v_number;

  return v_number;
end;
$$;

-- ============================================================
-- B. Participants (au-delà du responsable principal = support_tickets.assignee_user_id)
-- ============================================================
create table public.support_ticket_participants (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  unique (ticket_id, user_id)
);
create index idx_support_ticket_participants_ticket on public.support_ticket_participants(ticket_id);

alter table public.support_ticket_participants enable row level security;
create policy "support_ticket_participants_all_authenticated" on public.support_ticket_participants
  for all to authenticated using (true) with check (true);

-- ============================================================
-- C. Messages — réponse client vs note interne, séparés au niveau schéma
-- ============================================================
create table public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,

  author_type text not null check (author_type in ('portal_user', 'user')),
  author_portal_user_id uuid references public.portal_users(id) on delete set null,
  author_user_id uuid references public.profiles(id) on delete set null,

  message_type text not null check (message_type in ('client_reply', 'internal_note')),
  body text not null,

  created_at timestamptz not null default now(),

  constraint support_ticket_messages_author_matches_type check (
    (author_type = 'portal_user' and author_portal_user_id is not null and author_user_id is null)
    or (author_type = 'user' and author_user_id is not null and author_portal_user_id is null)
  ),
  -- Garde-fou au niveau schéma : un contact portail ne peut jamais être
  -- l'auteur d'une note interne, même si un bug applicatif tentait de le
  -- forcer (défense en profondeur, pas seulement une vérification serveur).
  constraint support_ticket_messages_portal_cannot_write_internal check (
    not (author_type = 'portal_user' and message_type = 'internal_note')
  )
);
create index idx_support_ticket_messages_ticket on public.support_ticket_messages(ticket_id, created_at asc);

alter table public.support_ticket_messages enable row level security;
create policy "support_ticket_messages_all_authenticated" on public.support_ticket_messages
  for all to authenticated using (true) with check (true);

-- ============================================================
-- D. Pièces jointes
-- ============================================================
create table public.support_ticket_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  message_id uuid references public.support_ticket_messages(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,

  file_name text not null,
  storage_path text not null,
  mime_type text not null,
  size_bytes bigint not null,

  uploaded_by_type text not null check (uploaded_by_type in ('portal_user', 'user')),
  uploaded_by_portal_user_id uuid references public.portal_users(id) on delete set null,
  uploaded_by_user_id uuid references public.profiles(id) on delete set null,

  created_at timestamptz not null default now()
);
create index idx_support_ticket_attachments_ticket on public.support_ticket_attachments(ticket_id);

alter table public.support_ticket_attachments enable row level security;
create policy "support_ticket_attachments_all_authenticated" on public.support_ticket_attachments
  for all to authenticated using (true) with check (true);

-- ============================================================
-- E. Historique/audit — jamais exposé au portail
-- ============================================================
create table public.support_ticket_status_history (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  field text not null check (field in ('status', 'priority', 'assignee')),
  old_value text,
  new_value text,
  changed_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index idx_support_ticket_status_history_ticket on public.support_ticket_status_history(ticket_id, created_at asc);

alter table public.support_ticket_status_history enable row level security;
create policy "support_ticket_status_history_all_authenticated" on public.support_ticket_status_history
  for all to authenticated using (true) with check (true);

-- ============================================================
-- F. Mapping statut interne → statut client (fonction, jamais une colonne dupliquée)
-- ============================================================
create or replace function public.support_ticket_client_status(p_internal_status text)
returns text
language sql
immutable
as $$
  select case p_internal_status
    when 'nouveau' then 'recu'
    when 'a_qualifier' then 'recu'
    when 'planifie' then 'recu'
    when 'en_cours' then 'en_cours'
    when 'bloque' then 'en_cours'
    when 'a_verifier' then 'en_cours'
    when 'en_attente_client' then 'en_attente_de_votre_retour'
    when 'termine' then 'resolu'
    when 'ferme' then 'resolu'
    else 'recu'
  end;
$$;

-- ============================================================
-- G. Stockage des pièces jointes — bucket privé, même modèle que
-- client-project-files (chemin {workspace_id}/{ticket_id}/... = frontière
-- RLS). Contrairement à client-project-files (réservé aux membres internes),
-- un contact portail doit aussi pouvoir uploader/télécharger SES PROPRES
-- pièces jointes de ticket — la policy vérifie donc en plus l'appartenance
-- réelle au ticket via support_tickets, jamais un chemin arbitraire.
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('support-ticket-files', 'support-ticket-files', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;

drop policy if exists "support_ticket_files_workspace_members" on storage.objects;
create policy "support_ticket_files_workspace_members"
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'support-ticket-files'
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id::text = (storage.foldername(name))[1]
        and wm.user_id = auth.uid()
        and wm.status = 'active'
    )
  )
  with check (
    bucket_id = 'support-ticket-files'
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id::text = (storage.foldername(name))[1]
        and wm.user_id = auth.uid()
        and wm.status = 'active'
    )
  );

drop policy if exists "support_ticket_files_portal_owner" on storage.objects;
create policy "support_ticket_files_portal_owner"
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'support-ticket-files'
    and exists (
      select 1 from public.support_tickets t
      where t.id::text = (storage.foldername(name))[2]
        and t.workspace_id::text = (storage.foldername(name))[1]
        and t.requester_portal_user_id = auth.uid()
    )
  )
  with check (
    bucket_id = 'support-ticket-files'
    and exists (
      select 1 from public.support_tickets t
      where t.id::text = (storage.foldername(name))[2]
        and t.workspace_id::text = (storage.foldername(name))[1]
        and t.requester_portal_user_id = auth.uid()
    )
  );

-- ============================================================
-- H. Permissions RBAC — convention module.action existante (cf. client_project.*)
-- ============================================================
insert into public.permissions (key, module, action, scope_type, description, is_sensitive) values
  ('ticket.view.workspace', 'ticket', 'view', 'workspace', 'Voir tous les tickets du workspace', false),
  ('ticket.view.assigned', 'ticket', 'view', 'assigned', 'Voir les tickets qui me sont assignés', false),
  ('ticket.create', 'ticket', 'create', 'workspace', 'Créer un ticket', false),
  ('ticket.assign', 'ticket', 'assign', 'workspace', 'Assigner un ticket', false),
  ('ticket.close', 'ticket', 'close', 'workspace', 'Clôturer un ticket', false),
  ('ticket.internal_note.write', 'ticket', 'internal_note_write', 'workspace', 'Écrire une note interne sur un ticket', false)
on conflict (key) do nothing;

insert into public.workspace_role_permissions (workspace_id, role_id, permission_id, scope)
select wr.workspace_id, wr.id, p.id, 'workspace'
from public.workspace_roles wr
cross join public.permissions p
where wr.role_key in ('owner', 'admin', 'manager', 'member')
  and p.module = 'ticket'
on conflict (role_id, permission_id) do nothing;
