-- ============================================================
-- 0038_prospects_linkedin.sql
-- Ajoute un champ LinkedIn dédié aux prospects (jusqu'ici uniquement
-- présent, pour une partie des contacts, dans custom_fields côté import
-- Pipedrive : "lgm_linkedinurl" ou "URL LinkedIn (Waalaxy)").
-- ============================================================

alter table public.prospects
  add column if not exists linkedin text;
