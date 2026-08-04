-- ============================================================
-- 0007_sources.sql
-- Wenoble Outils — gestion des sources commerciales (identifiant stable,
-- au lieu du texte libre codé en dur), avec migration sûre des données
-- existantes. À exécuter dans le SQL Editor du dashboard Supabase, APRÈS 0001-0006.
-- ============================================================

create table if not exists public.sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  is_active boolean not null default true,
  position double precision not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Empêche les doublons évidents (casse/espaces) au niveau base, en plus de la
-- vérification applicative avant création.
create unique index if not exists idx_sources_name_unique
  on public.sources (lower(btrim(name)));

alter table public.sources enable row level security;
drop policy if exists "sources_all_authenticated" on public.sources;
create policy "sources_all_authenticated" on public.sources
  for all to authenticated using (true) with check (true);

drop trigger if exists set_updated_at on public.sources;
create trigger set_updated_at before update on public.sources
  for each row execute function public.set_updated_at();

-- Identifiant stable sur l'affaire : un renommage de source ne casse jamais les
-- statistiques. La colonne texte `deals.source` est conservée pour compatibilité
-- (affichage direct, affaires importées sans source active correspondante).
alter table public.deals
  add column if not exists source_id uuid references public.sources(id) on delete set null;

create index if not exists idx_deals_source_id on public.deals(source_id);

-- ============================================================
-- Backfill : liste de sources canoniques déjà proposées dans l'application,
-- puis toute valeur de deals.source déjà utilisée mais absente de cette liste.
-- Aucune fusion automatique de variantes ambiguës (ex. "Réseau" / "Réseau
-- personnel" restent deux sources distinctes) : seule une action manuelle de
-- fusion (menu Gérer les sources) peut les regrouper.
-- ============================================================
do $$
declare
  canonical text[] := array[
    'LinkedIn', 'Recommandation', 'Prospection téléphonique', 'E-mail sortant',
    'Formulaire du site', 'Publicité', 'Événement', 'Réseau personnel',
    'Partenaire', 'Client existant', 'Autre'
  ];
  name_value text;
  pos double precision := 0;
begin
  if exists (select 1 from public.sources limit 1) then
    return; -- déjà initialisé, idempotent
  end if;

  foreach name_value in array canonical loop
    insert into public.sources (name, is_active, position)
    values (name_value, true, pos)
    on conflict do nothing;
    pos := pos + 1;
  end loop;

  -- Valeurs déjà utilisées dans les affaires mais absentes de la liste canonique.
  insert into public.sources (name, is_active, position)
  select distinct d.source, true, pos + row_number() over (order by d.source) - 1
  from public.deals d
  where d.source is not null and btrim(d.source) <> ''
    and not exists (
      select 1 from public.sources s where lower(btrim(s.name)) = lower(btrim(d.source))
    )
  on conflict do nothing;

  -- Rattache chaque affaire à sa source par correspondance exacte de texte.
  update public.deals d
  set source_id = s.id
  from public.sources s
  where d.source is not null
    and lower(btrim(d.source)) = lower(btrim(s.name))
    and d.source_id is null;
end $$;
