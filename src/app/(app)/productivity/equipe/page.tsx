import Link from "next/link";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getActiveTimeEntry, getOrCreateBoard, getTasksForBoard } from "@/lib/productivity/queries";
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
  const allMembers = await getWorkspaceMembersFull(supabase, workspace.id);
  // Membres ACTIFS uniquement : "suspended"/"invited"/"removed" n'apparaissent
  // pas ici — un compte suspendu ou pas encore accepté n'est pas un
  // collaborateur consultable dans Équipe (mais reste géré dans Paramètres > Membres).
  const members = allMembers.filter((m) => m.status === "active");
  const today = todayIso();
  const weekMonday = mondayOfIso(week || today);
  const weekDays = weekDaysFromMonday(weekMonday);

  const rows = await Promise.all(
    members.map(async (member) => {
      // Chaque membre actif a droit à une table Productivity, créée au
      // premier accès plutôt que d'exiger une action manuelle — jamais un
      // membre invisible simplement parce qu'il n'a jamais ouvert Productivity.
      const board = await getOrCreateBoard(supabase, workspace.id, member.user_id);
      if (!board) return null;

      const access = await getBoardAccess(supabase, workspace.id, user.id, board);
      const name = member.profile?.full_name || member.profile?.email || "Membre";
      const avatarUrl = member.profile?.avatar_url ?? null;
      const isSelf = member.user_id === user.id;

      if (!access.canView) {
        return { board, member, access, name, avatarUrl, isSelf, stats: null };
      }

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

      return {
        board,
        member,
        access,
        name,
        avatarUrl,
        isSelf,
        stats: { active: active.length, inProgress, todayCount, lateCount, doneCount, lastUpdated, activeEntry, estimatedMinutesWeek, weekRestantes: weekActive.length },
      };
    })
  );

  const visibleRows = rows.filter((r): r is NonNullable<typeof r> => Boolean(r));

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-heading text-lg font-semibold text-foreground">Équipe</h1>
          <p className="text-sm text-muted-foreground">Tous les membres actifs du workspace — pas un outil de surveillance permanente.</p>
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
            {visibleRows.map(({ board, name, stats }) => (
              <div key={board.id} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium text-foreground">{name}</p>
                {stats ? (
                  <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
                    <span>
                      {stats.weekRestantes} tâche{stats.weekRestantes > 1 ? "s" : ""} restante{stats.weekRestantes > 1 ? "s" : ""}
                    </span>
                    <span>{stats.inProgress} en cours</span>
                    {stats.lateCount > 0 && <span className="text-destructive">{stats.lateCount} en retard</span>}
                    <span>{formatMinutes(stats.estimatedMinutesWeek)} estimées</span>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">Table privée</p>
                )}
              </div>
            ))}
            {visibleRows.length === 0 && <p className="text-sm text-muted-foreground">Aucun membre actif pour l&apos;instant.</p>}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {visibleRows.map(({ board, member, name, avatarUrl, isSelf, stats }) => {
            const roleName = member.role_name;
            const cardContent = (
              <>
                <div className="flex items-center gap-2">
                  <Avatar className="size-7 shrink-0">
                    {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
                    <AvatarFallback className="bg-muted text-xs font-medium text-muted-foreground">{name.slice(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate font-medium text-foreground">{name}</p>
                      {isSelf && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">Toi</span>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {roleName ?? "Membre"} · {BOARD_VISIBILITY_LABELS[board.visibility]}
                    </p>
                  </div>
                </div>
                {stats ? (
                  <>
                    {stats.activeEntry && (
                      <p className="mt-1.5 truncate text-xs font-medium text-accent-orange">Timer actif : {stats.activeEntry.task?.title ?? "tâche"}</p>
                    )}
                    {stats.active === 0 ? (
                      <p className="mt-2 text-xs text-muted-foreground">Aucune tâche planifiée cette semaine</p>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
                        <span>{stats.active} en cours</span>
                        <span>{stats.todayCount} aujourd&apos;hui</span>
                        {stats.lateCount > 0 && <span className="text-destructive">{stats.lateCount} en retard</span>}
                        <span>{stats.doneCount} terminées</span>
                      </div>
                    )}
                    {stats.lastUpdated && (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Mise à jour {new Date(stats.lastUpdated).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">Table privée — tu n&apos;as pas accès au détail de ses tâches.</p>
                )}
              </>
            );
            // Un membre sans accès reste visible dans la liste (son existence
            // n'est jamais masquée) mais n'est pas cliquable vers une page
            // dont le contenu lui serait de toute façon refusé.
            return stats || isSelf ? (
              <Link key={board.id} href={isSelf ? "/productivity" : `/productivity/equipe/${member.user_id}`} className="rounded-lg border border-border p-4 transition-colors hover:bg-muted">
                {cardContent}
              </Link>
            ) : (
              <div key={board.id} className="rounded-lg border border-border p-4">
                {cardContent}
              </div>
            );
          })}
          {visibleRows.length === 0 && <p className="text-sm text-muted-foreground">Aucun membre actif pour l&apos;instant.</p>}
        </div>
      )}
    </div>
  );
}
