-- ============================================================
-- 0001_crm_schema.sql
-- Wenoble Outils — CRM (première tranche) : profiles, pipelines, stages, prospects, deals
-- À exécuter dans le SQL Editor du dashboard Supabase.
-- ============================================================

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  avatar_url text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- sync trigger: auth.users -> public.profiles (pas d'inscription, users créés dans le dashboard)
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, avatar_url, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.email),
    new.raw_user_meta_data->>'avatar_url',
    new.email
  )
  on conflict (id) do update
    set email = excluded.email;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create trigger on_auth_user_updated
  after update on auth.users
  for each row execute function public.handle_new_user();

-- generic updated_at trigger
create function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------- pipelines ----------
create table public.pipelines (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  position double precision not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at
  before update on public.pipelines for each row execute function public.set_updated_at();

-- ---------- pipeline_stages ----------
create table public.pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  pipeline_id uuid not null references public.pipelines(id) on delete cascade,
  name text not null,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_pipeline_stages_pipeline on public.pipeline_stages(pipeline_id);
create trigger set_updated_at
  before update on public.pipeline_stages for each row execute function public.set_updated_at();

-- ---------- prospects ----------
create table public.prospects (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  company text,
  email text,
  phone text,
  job_title text,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_prospects_owner on public.prospects(owner_id);
create index idx_prospects_search on public.prospects
  using gin (to_tsvector('simple',
    coalesce(first_name,'') || ' ' || coalesce(last_name,'') || ' ' || coalesce(company,'')));
create trigger set_updated_at
  before update on public.prospects for each row execute function public.set_updated_at();

-- ---------- deals ----------
create table public.deals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  prospect_id uuid not null references public.prospects(id) on delete restrict,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  stage_id uuid not null references public.pipeline_stages(id) on delete restrict,
  position double precision not null default 0,
  amount numeric(12,2),
  estimated_close_date date,
  status text not null default 'open' check (status in ('open', 'won', 'lost')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_deals_stage on public.deals(stage_id);
create index idx_deals_prospect on public.deals(prospect_id);
create index idx_deals_owner on public.deals(owner_id);
create trigger set_updated_at
  before update on public.deals for each row execute function public.set_updated_at();

-- ============================================================
-- RLS: outil interne partagé, tout utilisateur authentifié a un accès complet
-- ============================================================
alter table public.profiles enable row level security;
alter table public.pipelines enable row level security;
alter table public.pipeline_stages enable row level security;
alter table public.prospects enable row level security;
alter table public.deals enable row level security;

-- profiles: lecture pour tous les authentifiés (sélecteur responsable, avatars);
-- écriture uniquement via le trigger (security definer), pas de policy insert/update/delete nécessaire.
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated using (true);

-- pipelines / stages / prospects / deals: CRUD complet pour tout utilisateur authentifié
create policy "pipelines_all_authenticated" on public.pipelines
  for all to authenticated using (true) with check (true);

create policy "pipeline_stages_all_authenticated" on public.pipeline_stages
  for all to authenticated using (true) with check (true);

create policy "prospects_all_authenticated" on public.prospects
  for all to authenticated using (true) with check (true);

create policy "deals_all_authenticated" on public.deals
  for all to authenticated using (true) with check (true);
