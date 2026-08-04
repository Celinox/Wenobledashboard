import { requireActiveWorkspace } from "@/lib/workspace/session";
import { globalSearch } from "@/lib/search/service";
import { parseSearchQuery } from "@/lib/search/parse-query";
import { SearchResultsView } from "./_components/search-results-view";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const query = (q ?? "").trim();

  const { freeText, filters } = parseSearchQuery(query);
  const results =
    freeText.trim().length >= 2
      ? await globalSearch(supabase, workspace.id, user.id, workspace.role, freeText, filters, 200)
      : [];

  return <SearchResultsView query={query} initialResults={results} />;
}
