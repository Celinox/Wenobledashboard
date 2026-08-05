import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveTimeEntry } from "@/lib/productivity/queries";
import { TimerBar } from "./timer-bar";

// Composant serveur isolé pour que sa requête (secondaire — n'affecte jamais
// la structure de la page) ne bloque pas le rendu initial du shell : rendu
// dans un <Suspense> par AppLayout, jamais attendu avant l'affichage de la
// barre latérale/en-tête (cf. "données secondaires" du diagnostic chargement).
export async function TimerBarLoader({ supabase, workspaceId, userId }: { supabase: SupabaseClient; workspaceId: string; userId: string }) {
  const activeTimeEntry = await getActiveTimeEntry(supabase, workspaceId, userId);
  return <TimerBar entry={activeTimeEntry} />;
}
