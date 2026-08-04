import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getAllCategoriesForWorkspace, getBoardsForWorkspace, getCompletedTasks } from "@/lib/productivity/queries";
import { getBoardAccess } from "@/lib/productivity/access";
import { CompletedTasksView } from "./_components/completed-tasks-view";

function oneYearAgoIso() {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 1);
  return d.toISOString();
}

export default async function CompletedTasksPage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const boards = await getBoardsForWorkspace(supabase, workspace.id);
  const accessByBoard = await Promise.all(
    boards.map(async (board) => ({ board, access: await getBoardAccess(supabase, workspace.id, user.id, board) }))
  );
  const visibleBoards = accessByBoard.filter((b) => b.access.canView);
  const timeVisibleBoardIds = new Set(visibleBoards.filter((b) => b.access.canViewTime).map((b) => b.board.id));

  const tasks = await getCompletedTasks(
    supabase,
    visibleBoards.map((b) => b.board.id),
    { from: oneYearAgoIso() }
  );
  const categories = await getAllCategoriesForWorkspace(supabase, workspace.id);

  // Masque les temps si l'accès à cette table ne donne pas le droit de voir le temps (cf. section 24).
  const visibleTasks = tasks.map((t) => (timeVisibleBoardIds.has(t.board_id) ? t : { ...t, estimated_minutes: null, final_actual_seconds: null }));

  return <CompletedTasksView tasks={visibleTasks} categories={categories} currentUserId={user.id} />;
}
