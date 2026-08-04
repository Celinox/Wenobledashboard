import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getOrCreateBoard, getTasksForBoard, getCategories, getTimeEntriesForUser, getActiveTimeEntry } from "@/lib/productivity/queries";
import { mondayOfIso, weekDaysFromMonday } from "./_lib/week";
import { WeekBoardView } from "./_components/week-board-view";

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export default async function ProductivityPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { week } = await searchParams;

  const board = await getOrCreateBoard(supabase, workspace.id, user.id);
  if (!board) {
    return (
      <div className="p-8">
        <p className="text-sm text-muted-foreground">Le module Productivity n&apos;est pas encore disponible.</p>
      </div>
    );
  }

  const weekMonday = mondayOfIso(week || todayIso());
  const weekDays = weekDaysFromMonday(weekMonday);

  const [tasks, categories, weekEntries, activeEntry, { data: profile }] = await Promise.all([
    getTasksForBoard(supabase, board.id),
    getCategories(supabase, workspace.id, user.id),
    getTimeEntriesForUser(supabase, workspace.id, user.id, { from: `${weekDays[0]}T00:00:00.000Z`, to: `${weekDays[6]}T23:59:59.999Z` }),
    getActiveTimeEntry(supabase, workspace.id, user.id),
    supabase.from("profiles").select("full_name").eq("id", user.id).single(),
  ]);

  const secondsWeek = weekEntries.reduce((sum, e) => sum + (e.duration_seconds ?? 0), 0);
  const userName = profile?.full_name || user.email || "Toi";

  return (
    <WeekBoardView
      boardId={board.id}
      tasks={tasks}
      categories={categories}
      weekMonday={weekMonday}
      secondsWeek={secondsWeek}
      userName={userName}
      activeTimerTaskId={activeEntry?.task_id ?? null}
      canEdit
    />
  );
}
