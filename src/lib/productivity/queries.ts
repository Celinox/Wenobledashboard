import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError, isMissingColumnError } from "@/lib/supabase/errors";
import type {
  ProductivityBoard,
  ProductivityCategory,
  ProductivityTask,
  ProductivityTaskClosure,
  ProductivityTimeEntry,
  ProfileRef,
  TaskClosureSummary,
} from "./types";

function unwrapRef<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export async function getOrCreateBoard(supabase: SupabaseClient, workspaceId: string, userId: string): Promise<ProductivityBoard | null> {
  const { data: existing, error } = await supabase
    .from("productivity_boards")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("owner_user_id", userId)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  if (existing) return existing as ProductivityBoard;

  const { data: created, error: createError } = await supabase
    .from("productivity_boards")
    .insert({ workspace_id: workspaceId, owner_user_id: userId })
    .select("*")
    .single();
  if (createError) {
    if (isMissingTableError(createError.code)) return null;
    throw createError;
  }
  return created as ProductivityBoard;
}

export async function getBoardById(supabase: SupabaseClient, boardId: string): Promise<ProductivityBoard | null> {
  const { data, error } = await supabase
    .from("productivity_boards")
    .select("*, owner:profiles!productivity_boards_owner_user_id_fkey(id, full_name, email, avatar_url)")
    .eq("id", boardId)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  if (!data) return null;
  const row = data as unknown as Record<string, unknown>;
  return { ...(row as unknown as ProductivityBoard), owner: unwrapRef(row.owner as ProfileRef | ProfileRef[] | null) };
}

export async function getTasksForBoard(supabase: SupabaseClient, boardId: string): Promise<ProductivityTask[]> {
  const { data, error } = await supabase
    .from("productivity_tasks")
    .select("*")
    .eq("board_id", boardId)
    .is("archived_at", null)
    .order("position", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ProductivityTask[];
}

export async function getCategories(supabase: SupabaseClient, workspaceId: string, ownerUserId: string): Promise<ProductivityCategory[]> {
  const { data, error } = await supabase
    .from("productivity_categories")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("owner_user_id", ownerUserId)
    .order("position", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ProductivityCategory[];
}

export async function getActiveTimeEntry(supabase: SupabaseClient, workspaceId: string, userId: string): Promise<ProductivityTimeEntry | null> {
  const { data, error } = await supabase
    .from("productivity_time_entries")
    .select("*, task:productivity_tasks(id, title)")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .in("status", ["active", "paused"])
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return null;
    throw error;
  }
  if (!data) return null;
  const row = data as unknown as Record<string, unknown>;
  return { ...(row as unknown as ProductivityTimeEntry), task: unwrapRef(row.task as { id: string; title: string } | { id: string; title: string }[] | null) };
}

export async function getOpenPause(supabase: SupabaseClient, timeEntryId: string) {
  const { data, error } = await supabase
    .from("productivity_time_entry_pauses")
    .select("*")
    .eq("time_entry_id", timeEntryId)
    .is("resumed_at", null)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data;
}

export async function getTimeEntriesForTask(supabase: SupabaseClient, taskId: string): Promise<ProductivityTimeEntry[]> {
  const { data, error } = await supabase
    .from("productivity_time_entries")
    .select("*")
    .eq("task_id", taskId)
    .order("started_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ProductivityTimeEntry[];
}

export type TimeEntryFilters = {
  from?: string;
  to?: string;
  taskId?: string;
};

export async function getTimeEntriesForUser(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string,
  filters: TimeEntryFilters = {}
): Promise<ProductivityTimeEntry[]> {
  let query = supabase
    .from("productivity_time_entries")
    .select("*, task:productivity_tasks(id, title)")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .neq("status", "cancelled")
    .order("started_at", { ascending: false });
  if (filters.from) query = query.gte("started_at", filters.from);
  if (filters.to) query = query.lte("started_at", filters.to);
  if (filters.taskId) query = query.eq("task_id", filters.taskId);

  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as ProductivityTimeEntry),
    task: unwrapRef(row.task as { id: string; title: string } | { id: string; title: string }[] | null),
  }));
}

export async function getBoardsForWorkspace(supabase: SupabaseClient, workspaceId: string): Promise<ProductivityBoard[]> {
  const { data, error } = await supabase
    .from("productivity_boards")
    .select("*, owner:profiles!productivity_boards_owner_user_id_fkey(id, full_name, email, avatar_url)")
    .eq("workspace_id", workspaceId);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as ProductivityBoard),
    owner: unwrapRef(row.owner as ProfileRef | ProfileRef[] | null),
  }));
}

export async function getExplicitBoardPermissions(supabase: SupabaseClient, boardId: string, userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("productivity_board_permissions")
    .select("permission")
    .eq("board_id", boardId)
    .eq("user_id", userId);
  if (error) {
    if (isMissingTableError(error.code)) return new Set();
    throw error;
  }
  return new Set((data ?? []).map((r) => r.permission as string));
}

/** Temps réellement travaillé d'une session = (fin - début) - pauses, jamais négatif. */
function liveElapsedSeconds(entry: ProductivityTimeEntry, pauses: { paused_at: string; resumed_at: string | null; duration_seconds: number | null }[]): number {
  if (entry.status === "completed") return entry.duration_seconds ?? 0;
  const startedMs = new Date(entry.started_at).getTime();
  const nowMs = Date.now();
  const closedPauses = pauses.filter((p) => p.resumed_at).reduce((sum, p) => sum + (p.duration_seconds ?? 0), 0);
  const openPause = pauses.find((p) => !p.resumed_at);
  let elapsed = Math.round((nowMs - startedMs) / 1000) - closedPauses;
  if (openPause) elapsed -= Math.round((nowMs - new Date(openPause.paused_at).getTime()) / 1000);
  return Math.max(0, elapsed);
}

/** Récapitulatif de temps affiché dans la fenêtre de clôture — avant toute écriture (cf. section 10). */
export async function getTaskClosureSummary(supabase: SupabaseClient, taskId: string): Promise<TaskClosureSummary> {
  const [{ data: task }, entries, { data: subtasks }] = await Promise.all([
    supabase.from("productivity_tasks").select("estimated_minutes").eq("id", taskId).maybeSingle(),
    getTimeEntriesForTask(supabase, taskId),
    supabase.from("productivity_tasks").select("id, status").eq("parent_task_id", taskId),
  ]);

  const activeEntries = entries.filter((e) => e.status !== "cancelled");
  const entryIds = activeEntries.map((e) => e.id);
  const { data: pauseRows } = entryIds.length
    ? await supabase.from("productivity_time_entry_pauses").select("time_entry_id, paused_at, resumed_at, duration_seconds").in("time_entry_id", entryIds)
    : { data: [] as { time_entry_id: string; paused_at: string; resumed_at: string | null; duration_seconds: number | null }[] };

  const pausesByEntry = new Map<string, typeof pauseRows>();
  for (const p of pauseRows ?? []) {
    if (!pausesByEntry.has(p.time_entry_id)) pausesByEntry.set(p.time_entry_id, []);
    pausesByEntry.get(p.time_entry_id)!.push(p);
  }

  const calculatedSeconds = activeEntries.reduce((sum, e) => sum + liveElapsedSeconds(e, pausesByEntry.get(e.id) ?? []), 0);
  const pausedSeconds = (pauseRows ?? []).reduce((sum, p) => sum + (p.duration_seconds ?? 0), 0);
  const subtaskList = (subtasks ?? []) as { id: string; status: string }[];

  return {
    taskId,
    estimatedSeconds: task?.estimated_minutes != null ? task.estimated_minutes * 60 : null,
    calculatedSeconds,
    pausedSeconds,
    sessionsCount: activeEntries.length,
    openSubtasksCount: subtaskList.filter((s) => s.status !== "done" && s.status !== "cancelled").length,
    totalSubtasksCount: subtaskList.length,
  };
}

export async function getTaskClosures(supabase: SupabaseClient, taskId: string): Promise<ProductivityTaskClosure[]> {
  const { data, error } = await supabase
    .from("productivity_task_closures")
    .select("*, closed_by:profiles!productivity_task_closures_closed_by_user_id_fkey(id, full_name, email, avatar_url)")
    .eq("task_id", taskId)
    .order("closed_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as ProductivityTaskClosure),
    closed_by: unwrapRef(row.closed_by as ProfileRef | ProfileRef[] | null),
  }));
}

export type CompletedTaskFilters = {
  from?: string;
  to?: string;
  ownerUserId?: string;
  categoryId?: string;
  linkedEntityType?: string;
};

/** Tâches terminées (top-level) du workspace, tous propriétaires confondus visibles par l'appelant (filtré par board_id en amont). */
export async function getCompletedTasks(
  supabase: SupabaseClient,
  boardIds: string[],
  filters: CompletedTaskFilters = {}
): Promise<ProductivityTask[]> {
  if (boardIds.length === 0) return [];
  let query = supabase
    .from("productivity_tasks")
    .select("*, owner:profiles!productivity_tasks_owner_user_id_fkey(id, full_name, email, avatar_url)")
    .in("board_id", boardIds)
    .eq("status", "done")
    .is("archived_at", null)
    .order("completed_at", { ascending: false });
  if (filters.from) query = query.gte("completed_at", filters.from);
  if (filters.to) query = query.lte("completed_at", filters.to);
  if (filters.ownerUserId) query = query.eq("owner_user_id", filters.ownerUserId);
  if (filters.categoryId) query = query.eq("category_id", filters.categoryId);
  if (filters.linkedEntityType) query = query.eq("linked_entity_type", filters.linkedEntityType);

  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as ProductivityTask),
    owner: unwrapRef(row.owner as ProfileRef | ProfileRef[] | null),
  }));
}

export async function getAllCategoriesForWorkspace(supabase: SupabaseClient, workspaceId: string): Promise<ProductivityCategory[]> {
  const { data, error } = await supabase.from("productivity_categories").select("*").eq("workspace_id", workspaceId);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ProductivityCategory[];
}

export async function getPinnedBoardIds(supabase: SupabaseClient, workspaceId: string, userId: string): Promise<string[]> {
  const { data, error } = await supabase.from("productivity_board_pins").select("board_id").eq("workspace_id", workspaceId).eq("user_id", userId);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []).map((r) => r.board_id as string);
}
