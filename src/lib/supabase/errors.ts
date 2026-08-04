// Une table absente peut remonter sous plusieurs codes différents selon le
// chemin emprunté : "42P01" (Postgres, undefined_table), "PGRST205"
// (PostgREST, table introuvable dans son cache de schéma), ou "PGRST200"
// (PostgREST, relation FK introuvable — typiquement un embed vers une table
// qui n'existe pas encore) — tous signifient la même chose ici : la
// migration correspondante n'a pas encore été appliquée.
export function isMissingTableError(code: string | undefined | null) {
  return code === "42P01" || code === "PGRST205" || code === "PGRST200";
}

// Une colonne absente (migration pas encore appliquée) remonte sous "42703"
// (Postgres, undefined_column) côté PostgREST.
export function isMissingColumnError(code: string | undefined | null) {
  return code === "42703";
}
