-- ============================================================
-- 0041_fix_missing_stage_workspace_id.sql
-- La migration 0040 a inséré les étapes "No show" et "À Relancer" sans
-- renseigner workspace_id, ce qui les rend invisibles à toute requête
-- filtrée par workspace (ex. moveDealStage -> "Étape cible introuvable.").
-- Ce script backfill workspace_id sur toute étape orpheline en le
-- déduisant du workspace_id de sa pipeline parente (même logique que le
-- backfill original de la 0009).
-- ============================================================

update public.pipeline_stages ps
set workspace_id = p.workspace_id
from public.pipelines p
where ps.pipeline_id = p.id
  and ps.workspace_id is null
  and p.workspace_id is not null;
