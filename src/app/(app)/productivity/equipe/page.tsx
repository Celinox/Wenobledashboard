import Link from "next/link";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getActiveTimeEntry, getBoardsForWorkspace, getTasksForBoard } from "@/lib/productivity/queries";
import { getBoardAccess } from "@/lib/productivity/access";
import { getWorkspaceMembersFull } from "@/lib/permissions/queries";
import { BOARD_VISIBILITY_LABELS } from "@/lib/productivity/types";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { mondayOfIso, weekDaysFromMonday, weekLabel } from "../_lib/week";

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function formatMinutes(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

export default async function ProductivityTeamPage({ searchParams }: { searchParams: Promise<{ view?: string; week?: string }> }) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { view, week } = await searchParams;
  const showOverview = view === "overview";
  const [boards, members] = await Promise.all([getBoardsForWorkspace(supabase, workspace.id), getWorkspaceMembersFull(supabase, workspace.id)]);
  const roleByUserId = new Map(members.map((m) => [m.user_id, m.role_name]));
  const today = todayIso();
  const weekMonday = mondayOfIso(week || today);
  const weekDays = weekDaysFromMonday(weekMonday);

  const visibleBoards = await Promise.all(
    boards.map(async (board) => {
      const access = await getBoardAccess(supabase, workspace.id, user.id, board);
      if (!access.canView) return null;
      const tasks = await getTasksForBoard(supabase, board.id);
      const topLevel = tasks.filter((t) => !t.parent_task_id);
      const active = topLevel.filter((t) => t.status !== "done" && t.status !== "cancelled");
      const inProgress = active.filter((t) => t.status === "in_progress").length;
      const todayCount = topLevel.filter((t) => t.planned_date === today).length;
      const lateCount = active.filter((t) => t.due_date && t.due_date < today).length;
      const doneCount = topLevel.filter((t) => t.status === "done").length;
      const lastUpdated = topLevel.reduce<string | null>((max, t) => (!max || t.updated_at > max ? t.updated_at : max), null);
      const activeEntry = access.canViewTime ? await getActiveTimeEntry(supabase, workspace.id, board.owner_user_id) : null;

      const weekActive = active.filter((t) => !t.planned_date || weekDays.includes(t.planned_date));
      const estimatedMinutesWeek = weekActive.reduce((sum, t) => sum + (t.estimated_minutes ?? 0), 0);

      return { board, access, active: active.length, inProgress, todayCount, lateCount, doneCount, lastUpdated, activeEntry, estimatedMinutesWeek, weekRestantes: weekActive.length };
    })
  );

  const rows = visibleBoards.filter((r): r is NonNullable<typeof r> => Boolean(r));

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-heading text-lg font-semibold text-foreground">Équipe</h1>
          <p className="text-sm text-muted-foreground">Semaines des collaborateurs que tu es autorisé·e à consulter — pas un outil de surveillance permanente.</p>
        </div>
        <div className="flex rounded-lg border border-border">
          <Link href="/productivity/equipe" className={`px-2.5 py-1 text-xs ${!showOverview ? "bg-accent-orange text-white" : "text-muted-foreground"}`}>
            Membres
          </Link>
          <Link href="/productivity/equipe?view=overview" className={`px-2.5 py-1 text-xs ${showOverview ? "bg-accent-orange text-white" : "text-muted-foreground"}`}>
            Vue d&apos;ensemble
          </Link>
        </div>
      </div>

      {showOverview ? (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{weekLabel(weekMonday)}</p>
          <div className="space-y-2">
            {rows.map(({ board, inProgress, weekRestantes, lateCount, estimatedMinutesWeek }) => {
              const name = board.owner?.full_name || board.owner?.email || "Membre";
              return (
                <div key={board.id} className="rounded-lg border border-border p-3 text-sm">
                  <p className="font-medium text-foreground">{name}</p>
                  <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
                    <span>{weekRestantes} tâche{weekRestantes > 1 ? "s" : ""} restante{weekRestantes > 1 ? "s" : ""}</span>
                    <span>{inProgress} en cours</span>
                    {lateCount > 0 && <span className="text-destructive">{lateCount} en retard</span>}
                    <span>{formatMinutes(estimatedMinutesWeek)} estimées</span>
                  </div>
                </div>
              );
            })}
            {rows.length === 0 && <p className="text-sm text-muted-foreground">Aucune donnée accessible pour l&apos;instant.</p>}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {rows.map(({ board, active, todayCount, lateCount, doneCount, lastUpdated, activeEntry }) => {
            const isSelf = board.owner_user_id === user.id;
            const roleName = roleByUserId.get(board.owner_user_id);
            return (
              <Link
                key={board.id}
                href={isSelf ? "/productivity" : `/productivity/equipe/${board.owner_user_id}`}
                className="rounded-lg border border-border p-4 transition-colors hover:bg-muted"
              >
                <div className="flex items-center gap-2">
                  <Avatar className="size-7 shrink-0">
                    {board.owner?.avatar_url && <AvatarImage src={board.owner.avatar_url} alt="" />}
                    <AvatarFallback className="bg-muted text-xs font-medium text-muted-foreground">
                      {(board.owner?.full_name || board.owner?.email || "?").slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate font-medium text-foreground">{board.owner?.full_name || board.owner?.email || "Membre"}</p>
                      {isSelf && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">Toi</span>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {roleName ?? "Membre"} · {BOARD_VISIBILITY_LABELS[board.visibility]}
                    </p>
                  </div>
                </div>
                {activeEntry && (
                  <p className="mt-1.5 truncate text-xs font-medium text-accent-orange">Timer actif : {activeEntry.task?.title ?? "tâche"}</p>
                )}
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
                  <span>{active} en cours</span>
                  <span>{todayCount} aujourd&apos;hui</span>
                  {lateCount > 0 && <span className="text-destructive">{lateCount} en retard</span>}
                  <span>{doneCount} terminées</span>
                </div>
                {lastUpdated && (
                  <p className="mt-1 text-[11px] text-muted-foreground">Mise à jour {new Date(lastUpdated).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</p>
                )}
              </Link>
            );
          })}
          {rows.length === 0 && <p className="text-sm text-muted-foreground">Aucune table accessible pour l&apos;instant.</p>}
        </div>
      )}
    </div>
  );
}
