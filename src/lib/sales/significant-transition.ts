// Transitions statistiquement significatives : nécessitent une confirmation
// explicite avant d'être comptabilisées (ou non) — uniquement quand la destination
// appartient au Pipeline Vente verrouillé (une pipeline CRM classique peut avoir
// une étape qui s'appelle aussi « Gagné » sans rapport avec les statistiques de vente).
export function isSignificantTransition(
  fromStageName: string,
  toStageName: string,
  toStageIsLocked: boolean
) {
  if (!toStageIsLocked) return false;
  if (toStageName === "Gagné" || toStageName === "Perdu") return true;
  if (fromStageName === "R1" && toStageName === "R2") return true;
  return false;
}
