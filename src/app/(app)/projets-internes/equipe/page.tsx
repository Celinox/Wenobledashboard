import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getWorkspaceMembers } from "@/lib/workspace/queries";
import { getTasksByAssignees, getInternalProjects, projectsByDri } from "@/lib/internal-projects/queries";
import { canSeeAllConfidentialProjects } from "@/lib/internal-projects/permissions";
import { isOverdue } from "@/lib/internal-projects/types";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

// Charge simple, explicable : basée sur le nombre de tâches actives et le
// nombre de projets dont la personne est DRI — jamais présentée comme une
// mesure exacte de performance (section 19 du cahier des charges).
function workloadLevel(activeTasks: number, driCount: number): { label: string; tone: string } {
  const score = activeTasks + driCount * 2;
  if (score === 0) return { label: "Disponible", tone: "text-muted-foreground" };
  if (score <= 4) return { label: "Charge normale", tone: "text-foreground" };
  if (score <= 8) return { label: "Chargé", tone: "text-warning" };
  return { label: "Surcharge potentielle", tone: "text-destructive" };
}

export default async function EquipePage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const [members, tasks, projects] = await Promise.all([
    getWorkspaceMembers(supabase, workspace.id),
    getTasksByAssignees(supabase, workspace.id),
    getInternalProjects(supabase, workspace.id, user.id, canSeeAllConfidentialProjects(workspace.role)),
  ]);

  const activeMembers = members.filter((m) => m.status === "active");

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Équipe</h1>
        <p className="text-sm text-muted-foreground">
          Répartition des responsabilités et de la charge — pas un outil de surveillance individuelle.
        </p>
      </div>

      <div className="space-y-3">
        {activeMembers.map((member) => {
          const memberTasks = tasks.filter((t) => t.assignee_user_id === member.user_id);
          const overdueCount = memberTasks.filter((t) => isOverdue(t.due_date, t.status)).length;
          const blockedCount = memberTasks.filter((t) => t.status === "blocked").length;
          const driProjects = projectsByDri(projects, member.user_id);
          const nextDeadline = memberTasks
            .filter((t) => t.due_date)
            .sort((a, b) => new Date(a.due_date!).getTime() - new Date(b.due_date!).getTime())[0];
          const workload = workloadLevel(memberTasks.length, driProjects.length);

          return (
            <div
              key={member.id}
              className="flex flex-wrap items-center gap-4 rounded-md border border-border p-4"
            >
              <Avatar>
                <AvatarFallback className="bg-accent-orange text-white">
                  {initials(member.profile?.full_name || member.profile?.email || "?")}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-40 flex-1">
                <p className="font-medium text-foreground">{member.profile?.full_name || member.profile?.email}</p>
                <p className="text-xs capitalize text-muted-foreground">{member.role}</p>
              </div>
              <div className="text-center text-sm">
                <p className="font-medium text-foreground">{memberTasks.length}</p>
                <p className="text-xs text-muted-foreground">en cours</p>
              </div>
              <div className="text-center text-sm">
                <p className={`font-medium ${overdueCount > 0 ? "text-destructive" : "text-foreground"}`}>{overdueCount}</p>
                <p className="text-xs text-muted-foreground">en retard</p>
              </div>
              <div className="text-center text-sm">
                <p className={`font-medium ${blockedCount > 0 ? "text-destructive" : "text-foreground"}`}>{blockedCount}</p>
                <p className="text-xs text-muted-foreground">bloquées</p>
              </div>
              <div className="text-center text-sm">
                <p className="font-medium text-foreground">{driProjects.length}</p>
                <p className="text-xs text-muted-foreground">projets DRI</p>
              </div>
              <div className="text-center text-sm">
                <p className="font-medium text-foreground">
                  {nextDeadline?.due_date ? new Date(nextDeadline.due_date).toLocaleDateString("fr-FR") : "—"}
                </p>
                <p className="text-xs text-muted-foreground">prochaine échéance</p>
              </div>
              <div className="text-center text-sm">
                <p className={`font-medium ${workload.tone}`}>{workload.label}</p>
                <p className="text-xs text-muted-foreground">charge estimée</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
