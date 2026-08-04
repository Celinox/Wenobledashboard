// Petit dictionnaire de synonymes métier — élargit la requête brute avec des
// variantes courantes avant de construire les motifs ILIKE. Volontairement
// simple (pas de NLP) : une requête peut matcher plusieurs synonymes, jamais
// l'inverse (on n'essaie pas de deviner l'intention).
const SYNONYM_GROUPS: string[][] = [
  ["affaire", "deal", "opportunite", "opportunité"],
  ["prospect", "contact"],
  ["proposition", "propal"],
  ["devis", "quote"],
  ["abonnement", "recurrent", "récurrent"],
  ["paiement", "encaissement"],
  ["tache", "tâche", "action"],
  ["blocage", "blocker", "bloquee", "bloquée"],
  ["responsable", "dri"],
  ["client", "entreprise"],
];

export function expandWithSynonyms(term: string): string[] {
  const lower = term.toLowerCase();
  const matches = new Set<string>([lower]);
  for (const group of SYNONYM_GROUPS) {
    if (group.includes(lower)) {
      group.forEach((g) => matches.add(g));
    }
  }
  return Array.from(matches);
}
