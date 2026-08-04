-- ============================================================
-- 0014_fix_provider_availability.sql
-- La migration 0012 marquait Claude et Fireflies is_available=true car ils
-- étaient pensés comme des serveurs MCP génériques (n'importe quelle URL
-- fonctionnait). Après le retrait du MCP (0013), leurs adaptateurs API
-- réels (QontoApiAdapter, FirefliesApiAdapter, ClaudeApiAdapter,
-- UbersuggestApiAdapter) ne sont que des structures non branchées sur une
-- vraie requête — ils ne doivent donc plus apparaître comme "Disponible"
-- dans la galerie. Seul Pappers a un adaptateur réellement testable.
-- ============================================================

update public.integration_providers set is_available = false where slug in ('claude', 'fireflies', 'qonto', 'ubersuggest');
update public.integration_providers set is_available = true where slug = 'pappers';
