-- ============================================================
-- 0031_crm_companies.sql
-- Audit CRM/Ventes/Fireflies — première tranche (§4-5 de l'ordre d'intervention) :
-- introduit Entreprise comme entité propre, garde `prospects` comme entité
-- "contact" existante (décision : ne pas créer un objet Contact séparé du
-- Prospect — trop de migration pour un gain marginal vu que l'audit n'a
-- trouvé aucune table `contacts` à réconcilier). `prospects.company` (texte
-- libre) est conservé pour compatibilité, jamais supprimé automatiquement.
--
-- Ajoute aussi la traçabilité de conversion prospect -> affaire (§20-21) :
-- aucune fonction de "conversion" n'existait avant cette migration (confirmé
-- par audit exhaustif), la première affaire créée pour un prospect marque
-- désormais ce prospect comme converti, sans jamais le supprimer.
-- ============================================================

-- ---------- entreprises ----------
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  -- normalisation simple (trim + lower) utilisée pour la détection de doublons
  -- à la saisie — jamais de fusion automatique, seulement une suggestion.
  normalized_name text not null,
  domain text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.companies enable row level security;
create policy "companies_all_authenticated" on public.companies
  for all to authenticated using (true) with check (true);
create trigger set_updated_at before update on public.companies
  for each row execute function public.set_updated_at();

create index if not exists idx_companies_workspace on public.companies(workspace_id);
create index if not exists idx_companies_normalized_name on public.companies(workspace_id, normalized_name);
create index if not exists idx_companies_domain on public.companies(workspace_id, domain) where domain is not null;

-- ---------- lien prospects -> entreprise ----------
alter table public.prospects add column if not exists company_id uuid references public.companies(id) on delete set null;
create index if not exists idx_prospects_company_id on public.prospects(company_id) where company_id is not null;

-- ---------- traçabilité de conversion prospect -> affaire ----------
alter table public.prospects add column if not exists converted_at timestamptz;
alter table public.prospects add column if not exists converted_deal_id uuid references public.deals(id) on delete set null;

-- ---------- rétro-remplissage : une entreprise par valeur distincte de prospects.company ----------
-- Ne touche que les prospects ayant un `company` texte non vide et sans
-- company_id déjà défini. Regroupe par nom normalisé (trim+lower) pour éviter
-- de créer deux entreprises pour "Dupont SAS" et "dupont sas ".
insert into public.companies (workspace_id, name, normalized_name)
select distinct on (p.workspace_id, lower(trim(p.company)))
  p.workspace_id,
  trim(p.company),
  lower(trim(p.company))
from public.prospects p
where p.company is not null
  and trim(p.company) <> ''
  and p.company_id is null
order by p.workspace_id, lower(trim(p.company)), p.created_at asc
on conflict do nothing;

update public.prospects p
set company_id = c.id
from public.companies c
where p.company_id is null
  and p.company is not null
  and trim(p.company) <> ''
  and c.workspace_id = p.workspace_id
  and c.normalized_name = lower(trim(p.company));

-- ---------- rétro-remplissage : marquer converti tout prospect ayant déjà une affaire ----------
-- Prend la première affaire créée (created_at asc) comme "affaire de conversion".
update public.prospects p
set converted_at = d.created_at,
    converted_deal_id = d.id
from (
  select distinct on (prospect_id) prospect_id, id, created_at
  from public.deals
  order by prospect_id, created_at asc
) d
where p.id = d.prospect_id
  and p.converted_at is null;
