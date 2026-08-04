import { notFound } from "next/navigation";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getBoardsForWorkspace, getTasksForBoard, getCategories, getTimeEntriesForUser, getActiveTimeEntry } from "@/lib/productivity/queries";
import { getBoardAccess } from "@/lib/productivity/access";
import { mondayOfIso, weekDaysFromMonday } from "../../_lib/week";
import { WeekBoardView } from "../../_components/week-board-view";

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export default async function TeammateBoardPage({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<{ week?: string }> }) {
  const { userId } = await params;
  const { week } = await searchParams;
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const boards = await getBoardsForWorkspace(supabase, workspace.id);
  const board = boards.find((b) => b.owner_user_id === userId);
  if (!board) notFound();

  const access = await getBoardAccess(supabase, workspace.id, user.id, board);
  if (!access.canView) notFound();

  const weekMonday = mondayOfIso(week || todayIso());
  const weekDays = weekDaysFromMonday(weekMonday);

  const [tasks, categories, weekEntries, activeEntry] = await Promise.all([
    getTasksForBoard(supabase, board.id),
    getCategories(supabase, workspace.id, userId),
    access.canViewTime ? getTimeEntriesForUser(supabase, workspace.id, userId, { from: `${weekDays[0]}T00:00:00.000Z`, to: `${weekDays[6]}T23:59:59.999Z` }) : Promise.resolve([]),
    access.canViewTime ? getActiveTimeEntry(supabase, workspace.id, userId) : Promise.resolve(null),
  ]);
  const secondsWeek = weekEntries.reduce((sum, e) => sum + (e.duration_seconds ?? 0), 0);
  const ownerName = board.owner?.full_name || board.owner?.email || "ce membre";

  return (
    <div>
      <div className="mx-auto max-w-6xl px-6 pt-4">
        <div className="rounded-lg border border-accent-orange/40 bg-accent-orange/10 px-3 py-2 text-sm text-accent-orange">
          Semaine de {ownerName} — Mode consultation{access.canEdit ? " (modification autorisée)" : ""}
        </div>
      </div>
      <WeekBoardView
        boardId={board.id}
        tasks={tasks}
        categories={categories}
        weekMonday={weekMonday}
        secondsWeek={secondsWeek}
        userName={ownerName}
        activeTimerTaskId={activeEntry?.task_id ?? null}
        canEdit={access.canEdit}
        readOnlyLabel="consultation"
      />
    </div>
  );
}
