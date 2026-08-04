-- ============================================================
-- 0027_calendar.sql
-- Calendrier partagé Wenoble : calendrier personnel auto-créé par membre,
-- calendriers partagés avec permissions, événements avec participants,
-- récurrence simplifiée (exceptions par date), rappels internes.
-- ============================================================

-- ============================================================
-- A. Calendriers (personnels et partagés)
-- ============================================================
create table if not exists public.calendars (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid references public.profiles(id) on delete cascade,
  name text not null,
  description text,
  calendar_type text not null default 'shared' check (calendar_type in ('personal', 'shared')),
  default_visibility text not null default 'detailed' check (default_visibility in ('private', 'busy_only', 'detailed')),
  configuration jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (workspace_id, owner_user_id, calendar_type)
);

alter table public.calendars enable row level security;
create policy "calendars_all_authenticated" on public.calendars
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.calendars
  for each row execute function public.set_updated_at();

-- Auto-création du calendrier personnel à l'arrivée d'un membre.
create or replace function public.create_personal_calendar()
returns trigger as $$
begin
  insert into public.calendars (workspace_id, owner_user_id, name, calendar_type)
  values (new.workspace_id, new.user_id, 'Mon calendrier', 'personal')
  on conflict (workspace_id, owner_user_id, calendar_type) do nothing;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists workspace_member_created_calendar on public.workspace_members;
create trigger workspace_member_created_calendar
  after insert on public.workspace_members
  for each row execute function public.create_personal_calendar();

-- Backfill des membres existants.
insert into public.calendars (workspace_id, owner_user_id, name, calendar_type)
select workspace_id, user_id, 'Mon calendrier', 'personal' from public.workspace_members
on conflict (workspace_id, owner_user_id, calendar_type) do nothing;

-- ============================================================
-- B. Permissions sur un calendrier (au-delà du propriétaire)
-- ============================================================
create table if not exists public.calendar_permissions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  calendar_id uuid not null references public.calendars(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  permission text not null check (permission in ('view_availability', 'view_details', 'create', 'edit_own', 'edit_all', 'manage')),
  granted_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (calendar_id, user_id, permission)
);

alter table public.calendar_permissions enable row level security;
create policy "calendar_permissions_all_authenticated" on public.calendar_permissions
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.calendar_permissions
  for each row execute function public.set_updated_at();

-- ============================================================
-- C. Événements
-- ============================================================
create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  calendar_id uuid not null references public.calendars(id) on delete cascade,
  organizer_user_id uuid references public.profiles(id) on delete set null,
  title text not null,
  description text,
  location text,
  meeting_url text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  timezone text not null default 'Europe/Paris',
  visibility text not null default 'default' check (visibility in ('default', 'private')),
  recurrence_rule text,
  recurrence_until date,
  recurrence_exceptions jsonb not null default '[]'::jsonb,
  recurrence_parent_id uuid references public.calendar_events(id) on delete cascade,
  occurrence_date date,
  linked_entity_type text,
  linked_entity_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check (ends_at >= starts_at)
);

create index if not exists calendar_events_range_idx on public.calendar_events(calendar_id, starts_at, ends_at);
create index if not exists calendar_events_recurrence_parent_idx on public.calendar_events(recurrence_parent_id);

alter table public.calendar_events enable row level security;
create policy "calendar_events_all_authenticated" on public.calendar_events
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.calendar_events
  for each row execute function public.set_updated_at();

-- ============================================================
-- D. Participants
-- ============================================================
create table if not exists public.calendar_event_attendees (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  external_email text,
  attendee_status text not null default 'pending' check (attendee_status in ('pending', 'accepted', 'declined', 'tentative')),
  attendee_role text not null default 'required' check (attendee_role in ('organizer', 'required', 'optional')),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create index if not exists calendar_event_attendees_event_idx on public.calendar_event_attendees(event_id);
create index if not exists calendar_event_attendees_user_idx on public.calendar_event_attendees(user_id);

alter table public.calendar_event_attendees enable row level security;
create policy "calendar_event_attendees_all_authenticated" on public.calendar_event_attendees
  for all to authenticated using (true) with check (true);

create trigger set_updated_at before update on public.calendar_event_attendees
  for each row execute function public.set_updated_at();

-- ============================================================
-- E. Rappels (internes uniquement — pas d'infrastructure d'e-mail dans ce projet)
-- ============================================================
create table if not exists public.calendar_event_reminders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reminder_type text not null default 'app' check (reminder_type in ('app')),
  minutes_before integer not null check (minutes_before >= 0),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists calendar_event_reminders_event_idx on public.calendar_event_reminders(event_id);

alter table public.calendar_event_reminders enable row level security;
create policy "calendar_event_reminders_all_authenticated" on public.calendar_event_reminders
  for all to authenticated using (true) with check (true);
