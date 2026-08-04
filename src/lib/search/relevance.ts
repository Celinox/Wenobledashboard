// Normalisation + calcul de pertinence partagés par tous les adaptateurs de
// src/lib/search/service.ts. Volontairement simple (pas de moteur dédié) :
// ILIKE au niveau base pour trouver les candidats, puis un score en mémoire
// pour le classement — cf. section "Logique de pertinence" du prompt.
export function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/** Échappe les caractères spéciaux ILIKE/PostgREST avant de bâtir un motif `%term%`. */
export function sanitizeForIlike(term: string): string {
  return term
    .replace(/[,()]/g, " ")
    .replace(/[%_]/g, (c) => `\\${c}`)
    .trim();
}

/**
 * Score un résultat par rapport à la requête : correspondance exacte du
 * titre > titre commençant par la requête > champ secondaire exact >
 * titre contenant la requête > champ secondaire contenant la requête.
 * `recencyBonus` (0-10) et `activeBonus` (0 ou 10) affinent le classement
 * sans jamais faire passer un vieux commentaire devant un titre exact.
 */
export function computeRelevance(
  query: string,
  title: string,
  secondaryFields: (string | null | undefined)[],
  opts?: { recencyBonus?: number; activeBonus?: number }
): number {
  const q = normalizeForMatch(query);
  const t = normalizeForMatch(title);
  let score = 0;

  if (t === q) score = 100;
  else if (t.startsWith(q)) score = 80;
  else if (t.includes(q)) score = 60;

  if (score === 0) {
    for (const field of secondaryFields) {
      if (!field) continue;
      const f = normalizeForMatch(field);
      if (f === q) {
        score = Math.max(score, 45);
      } else if (f.includes(q)) {
        score = Math.max(score, 30);
      }
    }
  } else {
    // Un match sur un champ secondaire ajoute un petit bonus même si le
    // titre matchait déjà (ex. "Dupont" trouvé à la fois dans le titre et
    // le nom du client renforce la confiance dans le résultat).
    for (const field of secondaryFields) {
      if (field && normalizeForMatch(field).includes(q)) {
        score += 5;
        break;
      }
    }
  }

  return score + (opts?.recencyBonus ?? 0) + (opts?.activeBonus ?? 0);
}

export function recencyBonus(updatedAt: string | null): number {
  if (!updatedAt) return 0;
  const days = (Date.now() - new Date(updatedAt).getTime()) / (1000 * 60 * 60 * 24);
  if (days < 7) return 10;
  if (days < 30) return 5;
  return 0;
}
