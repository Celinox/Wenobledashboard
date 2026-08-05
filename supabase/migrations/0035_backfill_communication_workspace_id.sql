-- Corrige la cause racine du bug "association Réunion/E-mail ↔ Affaire non
-- persistée" : toMeetingRow() (src/lib/crm/fireflies-search.ts) n'écrivait
-- jamais workspace_id lors de la création/resynchronisation des réunions
-- Fireflies. Sans workspace_id, la clause .eq("workspace_id", workspace.id)
-- de associateMeetingWithDeal/associateEmailWithDeal ne matchait aucune
-- ligne (NULL <> uuid), l'update touchait 0 ligne, et Supabase ne renvoie
-- pas d'erreur dans ce cas — l'échec était donc silencieux.
--
-- Ce correctif de code (déjà appliqué) empêche toute nouvelle ligne orpheline.
-- Cette migration répare les lignes déjà orphelines en dérivant leur
-- workspace_id depuis le prospect (source d'écriture unique à ce jour).

update public.communication_meetings cm
set workspace_id = p.workspace_id
from public.prospects p
where cm.prospect_id = p.id
  and cm.workspace_id is null;

update public.communication_emails ce
set workspace_id = p.workspace_id
from public.prospects p
where ce.prospect_id = p.id
  and ce.workspace_id is null;
