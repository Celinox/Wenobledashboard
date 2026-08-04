"use server";

import { requireActiveWorkspace } from "@/lib/workspace/session";
import { globalSearch } from "./service";
import { parseSearchQuery } from "./parse-query";
import type { SearchResultItem } from "./types";

/**
 * Point d'entrée unique appelé par la palette Cmd/K et par la page
 * /recherche — le frontend ne fait jamais de requête indépendante vers une
 * table : tout passe par ce service, qui fan-out en interne (voir service.ts).
 */
export async function runGlobalSearch(query: string, limit = 40): Promise<SearchResultItem[]> {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { freeText, filters } = parseSearchQuery(query);
  if (freeText.trim().length < 2) return [];
  return globalSearch(supabase, workspace.id, user.id, workspace.role, freeText, filters, limit);
}
