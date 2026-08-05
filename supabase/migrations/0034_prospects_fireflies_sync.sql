-- ============================================================
-- 0034_prospects_fireflies_sync.sql
-- Synchronisation Fireflies ciblée à l'ouverture d'une fiche prospect —
-- une seule colonne nullable, pas de FK, pas de risque d'ambiguïté
-- d'embed PostgREST (cf. incident de la migration 0031).
-- ============================================================

alter table public.prospects add column if not exists fireflies_synced_at timestamptz;
