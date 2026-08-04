-- ============================================================
-- 0015_enable_fireflies.sql
-- FirefliesApiAdapter est désormais réellement branché sur l'API GraphQL
-- Fireflies (authentification par token, vérifiée avec une vraie clé) —
-- le fournisseur redevient donc connectable.
-- ============================================================

update public.integration_providers set is_available = true where slug = 'fireflies';
