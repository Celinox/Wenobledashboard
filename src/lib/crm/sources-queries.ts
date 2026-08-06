import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError } from "@/lib/supabase/errors";

export type Source = {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  position: number;
  created_by: string | null;
  created_at: string;
};

export async function getSources(
  supabase: SupabaseClient,
  workspaceId: string,
  options: { includeArchived?: boolean } = {}
): Promise<Source[]> {
  let query = supabase
    .from("sources")
    .select("id, name, description, is_active, position, created_by, created_at")
    .eq("workspace_id", workspaceId)
    .order("position", { ascending: true });

  if (!options.includeArchived) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as Source[];
}

export type SourceUsage = {
  dealsCount: number;
  r1Count: number;
  closingCount: number; // affaires clôturées (gagnées ou perdues) rattachées à cette source
};

export async function getSourceUsage(
  supabase: SupabaseClient,
  workspaceId: string
): Promise<Record<string, SourceUsage>> {
  const { data, error } = await supabase
    .from("deals")
    .select("source_id, status, stage_id, pipeline_stages!deals_stage_id_fkey(name)")
    .eq("workspace_id", workspaceId)
    .not("source_id", "is", null);

  if (error) {
    if (isMissingTableError(error.code) || error.code === "42703") return {};
    throw error;
  }

  const usage: Record<string, SourceUsage> = {};
  for (const row of (data ?? []) as {
    source_id: string | null;
    status: string;
    pipeline_stages: { name: string } | { name: string }[] | null;
  }[]) {
    if (!row.source_id) continue;
    if (!usage[row.source_id]) usage[row.source_id] = { dealsCount: 0, r1Count: 0, closingCount: 0 };
    usage[row.source_id].dealsCount += 1;
    if (row.status === "won" || row.status === "lost") usage[row.source_id].closingCount += 1;
    const stageRow = Array.isArray(row.pipeline_stages) ? row.pipeline_stages[0] : row.pipeline_stages;
    if (stageRow?.name === "R1") usage[row.source_id].r1Count += 1;
  }
  return usage;
}
