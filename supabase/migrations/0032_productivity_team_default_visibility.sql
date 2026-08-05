-- ============================================================
-- 0032_productivity_team_default_visibility.sql
-- Correctif Équipe : aucune UI n'a jamais permis de choisir la visibilité
-- d'une table Productivity — toutes ont été créées avec le défaut silencieux
-- 'private' (migration 0025), ce qui fait apparaître "Table privée" pour
-- tout le monde alors que ce n'est le choix délibéré de personne.
-- Nouveau défaut produit (demandé) : une table est visible en lecture par
-- les membres actifs du workspace par défaut. 'private' reste une valeur
-- valide de la colonne pour un usage futur explicite, seul le défaut change.
-- ============================================================

alter table public.productivity_boards alter column visibility set default 'team';

update public.productivity_boards
set visibility = 'team'
where visibility = 'private';
