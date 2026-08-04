-- ============================================================
-- 0028_calendar_advanced.sql
-- Amélioration avancée du calendrier : couleurs, préférences d'affichage,
-- absences, connexions Google Calendar individuelles (schéma + colonnes).
-- N'altère aucune donnée existante des tables calendars/calendar_events (0027).
-- ============================================================

-- ============================================================
-- A. Couleurs et type d'événement
-- ============================================================
alter table public.calendars
  add column if not exists default_color text not null default 'orange'
    check (default_color in ('blue', 'green', 'purple', 'orange', 'yellow', 'red', 'pink', 'gray', 'turquoise'));

alter table public.calendar_events
  add column if not exists color text
    check (color is null or color in ('blue', 'green', 'purple', 'orange', 'yellow', 'red', 'pink', 'gray', 'turquoise')),
  add column if not exists event_kind text not null default 'event' check (event_kind in ('event', 'absence')),
  add column if not exists absence_type text check (absence_type is null or absence_type in ('conge', 'absence', 'deplacement', 'indisponibilite', 'teletravail', 'autre'));

-- ============================================================
-- B. Préférences d'affichage du calendrier, par utilisateur et par workspace
-- ============================================================
create table if not exists public.calendar_user_preferences (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  default_view text not null default 'week' check (default_view in ('day', 'week', 'month', 'planning', 'availability')),
  time_grid_step_minutes integer not null default 15 check (time_grid_step_minutes in (5, 10, 15, 30)),
  visual_density text not null default 'standard' check (visual_density in ('compact', 'standard', 'detailed')),
  visible_calendar_ids uuid[] not null default '{}',
  pinned_user_ids uuid[] not null default '{}',
  working_hours_configuration jsonb not null default '{"days": [1,2,3,4,5], "start": "09:00", "end": "18:00"}'::jsonb,
  timezone text not null default 'Europe/Paris',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

alter table public.calendar_user_preferences enable row level security;
create policy "calendar_user_preferences_all_authenticated" on public.calendar_user_preferences
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.calendar_user_preferences
  for each row execute function public.set_updated_at();

-- ============================================================
-- C. Connexions Google Calendar (une par utilisateur, jamais partagée)
-- ============================================================
create table if not exists public.external_calendar_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null default 'google' check (provider in ('google')),
  status text not null default 'connected' check (status in ('connected', 'error', 'expired', 'disconnected')),
  encrypted_access_token text,
  access_token_iv text,
  access_token_auth_tag text,
  encrypted_refresh_token text,
  refresh_token_iv text,
  refresh_token_auth_tag text,
  granted_scopes text[] not null default '{}',
  expires_at timestamptz,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id, provider)
);

alter table public.external_calendar_connections enable row level security;
create policy "external_calendar_connections_all_authenticated" on public.external_calendar_connections
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.external_calendar_connections
  for each row execute function public.set_updated_at();

-- ============================================================
-- D. Calendriers Google choisis pour la synchronisation
-- ============================================================
create table if not exists public.external_calendars (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  connection_id uuid not null references public.external_calendar_connections(id) on delete cascade,
  internal_calendar_id uuid not null references public.calendars(id) on delete cascade,
  external_calendar_id text not null,
  name text not null,
  external_color_id text,
  sync_mode text not null default 'availability_only' check (sync_mode in ('availability_only', 'read_only', 'bidirectional')),
  sync_direction text not null default 'google_to_wenoble' check (sync_direction in ('google_to_wenoble', 'wenoble_to_google', 'bidirectional')),
  access_role text,
  sync_token text,
  last_synced_at timestamptz,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, external_calendar_id)
);

alter table public.external_calendars enable row level security;
create policy "external_calendars_all_authenticated" on public.external_calendars
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.external_calendars
  for each row execute function public.set_updated_at();

-- ============================================================
-- E. Liaison événement Wenoble ↔ événement externe (anti-doublon)
-- ============================================================
create table if not exists public.calendar_event_external_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  event_id uuid references public.calendar_events(id) on delete cascade,
  external_calendar_id uuid not null references public.external_calendars(id) on delete cascade,
  external_event_id text not null,
  external_ical_uid text,
  external_etag text,
  source_system text not null default 'google' check (source_system in ('google')),
  last_external_update_at timestamptz,
  last_internal_update_at timestamptz,
  sync_status text not null default 'synced' check (sync_status in ('synced', 'pending', 'conflict', 'error')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (external_calendar_id, external_event_id)
);

create index if not exists calendar_event_external_links_event_idx on public.calendar_event_external_links(event_id);

alter table public.calendar_event_external_links enable row level security;
create policy "calendar_event_external_links_all_authenticated" on public.calendar_event_external_links
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.calendar_event_external_links
  for each row execute function public.set_updated_at();
