// Palette limitée et contrôlée (pas de sélecteur de couleur libre) : chaque
// section reçoit une teinte pastel déterministe selon sa position, uniquement
// pour faciliter le repérage visuel — jamais assez saturée pour concurrencer
// les couleurs de statut d'une tâche.
export const SECTION_COLOR_PALETTE = [
  { container: "bg-accent-orange/[0.04] border-accent-orange/20", header: "text-accent-orange" },
  { container: "bg-info/[0.04] border-info/20", header: "text-info" },
  { container: "bg-accent-purple/[0.04] border-accent-purple/20", header: "text-accent-purple" },
  { container: "bg-success/[0.04] border-success/20", header: "text-success" },
] as const;

export function sectionColor(index: number) {
  return SECTION_COLOR_PALETTE[index % SECTION_COLOR_PALETTE.length];
}
