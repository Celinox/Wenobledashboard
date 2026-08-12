// Badge de provenance réutilisable — chaque valeur affichée dans le module
// Finance doit indiquer sa nature, jamais un chiffre sans étiquette :
// Réel bancaire (transaction Qonto/manuelle), Calculé (agrégation de
// données réelles), Prévisionnel (hypothèse/projection), Saisi manuellement.
export type DataProvenance = "real" | "computed" | "forecast" | "manual";

const PROVENANCE_LABELS: Record<DataProvenance, string> = {
  real: "Réel bancaire",
  computed: "Calculé",
  forecast: "Prévisionnel",
  manual: "Saisi manuellement",
};

const PROVENANCE_STYLES: Record<DataProvenance, string> = {
  real: "border-success/40 bg-success/10 text-success",
  computed: "border-border text-muted-foreground",
  forecast: "border-accent-purple/40 bg-accent-purple/10 text-accent-purple",
  manual: "border-accent-orange/40 bg-accent-orange/10 text-accent-orange",
};

export function DataProvenanceBadge({ provenance }: { provenance: DataProvenance }) {
  return <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${PROVENANCE_STYLES[provenance]}`}>{PROVENANCE_LABELS[provenance]}</span>;
}
