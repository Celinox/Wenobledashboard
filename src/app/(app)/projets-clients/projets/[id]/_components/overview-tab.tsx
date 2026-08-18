import Link from "next/link";
import { AlertTriangle, Ban, Flag, FileText, Clock, LifeBuoy } from "lucide-react";
import type { ClientProjectActivityEntry } from "@/lib/client-projects/queries";
import type { SupportTicket } from "@/lib/tickets/types";
import { sectionColor } from "@/lib/client-projects/section-colors";
import {
  BLOCKER_TYPE_LABELS,
  OPEN_BLOCKER_STATUSES,
  isMilestoneLate,
  isTaskOverdue,
  type ClientProject,
  type ClientProjectBlocker,
  type ClientProjectDocument,
  type ClientProjectMilestone,
  type ClientProjectProgress,
  type ClientProjectSection,
  type ClientProjectTask,
} from "@/lib/client-projects/types";

function daysSince(iso: string) {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24)));
}

const ACTIVITY_LABELS: Record<string, string> = {
  task_created: "a créé la tâche",
  task_completed: "a marqué une tâche comme terminée",
  task_status_changed: "a changé le statut d'une tâche",
  document_added: "a ajouté un document",
  comment_added: "a commenté",
  mention: "a mentionné un collègue",
  dependency_created: "a créé une dépendance",
  dependency_removed: "a supprimé une dépendance",
  blocker_declared: "a déclaré un blocage",
  blocker_resolved: "a résolu un blocage",
  blocker_status_changed: "a changé le statut d'un blocage",
  milestone_created: "a créé un jalon",
  task_dependency_blocked: "une tâche a été bloquée automatiquement par une dépendance",
  task_dependency_unblocked: "une tâche a été débloquée automatiquement",
  dependency_reopened: "une dépendance a été rouverte",
  task_force_started: "a forcé le démarrage d'une tâche",
  dependency_cancelled_decision: "a statué sur une dépendance annulée",
  participant_added: "a ajouté un participant",
  participant_removed: "a retiré un participant",
  portal_status_changed: "a changé le statut du portail client",
  portal_published: "a publié des modifications au client",
  portal_contact_invited: "a invité un contact client",
  task_shared_with_client: "a partagé une tâche avec le client",
  document_shared_with_client: "a partagé un document avec le client",
};

export function OverviewTab({
  project,
  progress,
  sections,
  tasks,
  milestones,
  documents,
  blockers,
  activity,
  tickets,
  onOpenTask,
  onOpenSection,
}: {
  project: ClientProject;
  progress: ClientProjectProgress;
  sections: ClientProjectSection[];
  tasks: ClientProjectTask[];
  milestones: ClientProjectMilestone[];
  documents: ClientProjectDocument[];
  blockers: ClientProjectBlocker[];
  activity: ClientProjectActivityEntry[];
  tickets: SupportTicket[];
  onOpenTask: (taskId: string) => void;
  onOpenSection: (sectionId: string) => void;
}) {
  const openTickets = tickets.filter((t) => !["termine", "ferme", "en_attente_client"].includes(t.internal_status));
  const pendingTickets = tickets.filter((t) => t.internal_status === "en_attente_client");
  const resolvedTickets = tickets.filter((t) => ["termine", "ferme"].includes(t.internal_status));
  const upcomingMilestones = milestones
    .filter((m) => m.status !== "reached" && m.status !== "abandoned")
    .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  const nextMilestone = upcomingMilestones[0] ?? null;
  const lateMilestones = milestones.filter((m) => isMilestoneLate(m.due_date, m.status));
  const openBlockers = blockers
    .filter((b) => OPEN_BLOCKER_STATUSES.includes(b.status))
    .sort((a, b) => a.detected_at.localeCompare(b.detected_at));
  const criticalBlockers = openBlockers.filter((b) => b.severity === "critical");
  const oldestBlocker = openBlockers[0] ?? null;
  const overdueTasks = tasks.filter((t) => isTaskOverdue(t.due_date, t.status));
  const blockedTasks = tasks.filter((t) => t.status === "blocked" || t.dependency_blocked);
  const unassignedActiveTasks = tasks.filter((t) => !t.assignee_user_id && t.status !== "done" && t.status !== "cancelled");
  const pinnedDocuments = documents.filter((d) => d.is_pinned);
  const upcomingDeadlines = tasks
    .filter((t) => t.due_date && t.status !== "done" && t.status !== "cancelled")
    .sort((a, b) => (a.due_date as string).localeCompare(b.due_date as string))
    .slice(0, 5);
  const lastActivity = activity[0] ?? null;

  const attentionItems = [
    ...criticalBlockers.map((b) => ({
      key: `blocker-${b.id}`,
      label: `Blocage critique : ${b.title}`,
      taskId: b.task?.id ?? null,
    })),
    ...lateMilestones.map((m) => ({ key: `milestone-${m.id}`, label: `Jalon en retard : ${m.name}`, taskId: null })),
    ...unassignedActiveTasks.map((t) => ({ key: `unassigned-${t.id}`, label: `Sans responsable : ${t.title}`, taskId: t.id })),
    ...overdueTasks.map((t) => ({ key: `overdue-${t.id}`, label: `En retard : ${t.title}`, taskId: t.id })),
  ];

  return (
    <div className="space-y-4">
      {project.expected_outcome && (
        <div className="rounded-md border border-border bg-surface-subtle p-3 text-sm">
          <p className="font-medium text-foreground">Résultat attendu</p>
          <p className="text-muted-foreground">{project.expected_outcome}</p>
        </div>
      )}

      {project.description && <p className="text-sm text-foreground">{project.description}</p>}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-md border border-border p-3">
          <p className="text-2xl font-bold text-foreground">{progress.done}</p>
          <p className="text-xs text-muted-foreground">Tâches terminées</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className="text-2xl font-bold text-foreground">{progress.remaining}</p>
          <p className="text-xs text-muted-foreground">Tâches restantes</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className={`text-2xl font-bold ${progress.blocked > 0 ? "text-destructive" : "text-foreground"}`}>
            {progress.blocked}
          </p>
          <p className="text-xs text-muted-foreground">Tâches bloquées</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className={`text-2xl font-bold ${progress.overdue > 0 ? "text-destructive" : "text-foreground"}`}>
            {progress.overdue}
          </p>
          <p className="text-xs text-muted-foreground">Tâches en retard</p>
        </div>
      </div>

      {attentionItems.length > 0 && (
        <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium text-destructive">
            <AlertTriangle className="size-4" />
            Attention requise
          </p>
          <ul className="space-y-1">
            {attentionItems.map((item) => (
              <li key={item.key} className="text-sm">
                {item.taskId ? (
                  <button type="button" onClick={() => onOpenTask(item.taskId!)} className="text-left hover:underline">
                    {item.label}
                  </button>
                ) : (
                  item.label
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {blockedTasks.length > 0 && (
        <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium text-destructive">
            <Ban className="size-4" />
            Blocages actifs
          </p>
          <p className="text-sm text-foreground">
            {blockedTasks.length} tâche{blockedTasks.length !== 1 ? "s" : ""} bloquée{blockedTasks.length !== 1 ? "s" : ""}
            {criticalBlockers.length > 0 && (
              <span className="text-destructive"> · {criticalBlockers.length} blocage{criticalBlockers.length !== 1 ? "s" : ""} critique{criticalBlockers.length !== 1 ? "s" : ""}</span>
            )}
          </p>
          {oldestBlocker && (
            <button
              type="button"
              onClick={() => oldestBlocker.task && onOpenTask(oldestBlocker.task.id)}
              className="block w-full rounded-md border border-border bg-background p-2.5 text-left text-sm hover:bg-surface-subtle"
            >
              <p className="font-medium text-foreground">{oldestBlocker.title}</p>
              <p className="text-xs text-muted-foreground">{BLOCKER_TYPE_LABELS[oldestBlocker.blocker_type]}</p>
              {oldestBlocker.task && <p className="text-xs text-muted-foreground">Bloque : {oldestBlocker.task.title}</p>}
              <p className="text-xs text-muted-foreground">
                {oldestBlocker.owner && `Responsable : ${oldestBlocker.owner.full_name || oldestBlocker.owner.email}`}
                {oldestBlocker.next_action && ` · Prochaine action : ${oldestBlocker.next_action}`}
              </p>
              <p className="text-xs text-muted-foreground">
                {oldestBlocker.target_resolution_date && `Cible : ${new Date(oldestBlocker.target_resolution_date).toLocaleDateString("fr-FR")} · `}
                Depuis {daysSince(oldestBlocker.detected_at)} jour{daysSince(oldestBlocker.detected_at) !== 1 ? "s" : ""}
              </p>
            </button>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 rounded-md border border-border p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
            <Flag className="size-4 text-accent-purple" />
            Prochain jalon
          </p>
          {nextMilestone ? (
            <div className="text-sm">
              <p className="text-foreground">{nextMilestone.name}</p>
              {nextMilestone.due_date && (
                <p className="text-muted-foreground">Cible : {new Date(nextMilestone.due_date).toLocaleDateString("fr-FR")}</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Aucun jalon à venir.</p>
          )}
        </div>

        <div className="space-y-2 rounded-md border border-border p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
            <Clock className="size-4" />
            Prochaines échéances
          </p>
          {upcomingDeadlines.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune échéance à venir.</p>
          ) : (
            <ul className="space-y-1">
              {upcomingDeadlines.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => onOpenTask(t.id)} className="text-sm hover:underline">
                    {t.title}
                  </button>{" "}
                  <span className="text-xs text-muted-foreground">{new Date(t.due_date as string).toLocaleDateString("fr-FR")}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2 rounded-md border border-border p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
            <LifeBuoy className="size-4" />
            Tickets liés
          </p>
          {tickets.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun ticket lié à ce projet.</p>
          ) : (
            <div className="space-y-1 text-sm">
              <p className="text-muted-foreground">
                {openTickets.length} ouvert{openTickets.length !== 1 ? "s" : ""} · {pendingTickets.length} en attente client · {resolvedTickets.length} résolu{resolvedTickets.length !== 1 ? "s" : ""}
              </p>
              <ul className="space-y-1">
                {tickets.slice(0, 4).map((t) => (
                  <li key={t.id}>
                    <Link href={`/support/${t.id}`} className="hover:underline">
                      #{t.number} — {t.subject}
                    </Link>
                  </li>
                ))}
              </ul>
              {tickets.length > 4 && <p className="text-xs text-muted-foreground">+{tickets.length - 4} autre(s)</p>}
            </div>
          )}
        </div>

        <div className="space-y-2 rounded-md border border-border p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
            <FileText className="size-4" />
            Documents importants
          </p>
          {pinnedDocuments.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun document épinglé.</p>
          ) : (
            <ul className="space-y-1">
              {pinnedDocuments.map((d) => (
                <li key={d.id} className="text-sm">
                  {d.name}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2 rounded-md border border-border p-3">
          <p className="text-sm font-medium text-foreground">Dernière activité</p>
          {lastActivity ? (
            <p className="text-sm text-muted-foreground">
              <span className="text-foreground">{lastActivity.actor?.full_name || lastActivity.actor?.email || "?"}</span>{" "}
              {ACTIVITY_LABELS[lastActivity.event_type] ?? lastActivity.event_type}
              <span className="ml-1 text-xs">
                · {new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(lastActivity.created_at))}
              </span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Aucune activité récente.</p>
          )}
        </div>
      </div>

      {sections.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">Sections du projet</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {sections.map((section, index) => {
              const sectionTasks = tasks.filter((t) => t.section_id === section.id);
              const done = sectionTasks.filter((t) => t.status === "done").length;
              const blocked = sectionTasks.filter((t) => t.status === "blocked").length;
              const overdue = sectionTasks.filter((t) => isTaskOverdue(t.due_date, t.status)).length;
              const color = sectionColor(index);
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => onOpenSection(section.id)}
                  className={`space-y-1 rounded-lg border p-3 text-left transition-colors hover:brightness-95 ${color.container}`}
                >
                  <p className={`text-sm font-semibold ${color.header}`}>{section.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {sectionTasks.length} tâche{sectionTasks.length !== 1 ? "s" : ""} · {done} terminée{done !== 1 ? "s" : ""}
                    {blocked > 0 && <span className="text-destructive"> · {blocked} bloquée{blocked !== 1 ? "s" : ""}</span>}
                    {overdue > 0 && <span className="text-destructive"> · {overdue} en retard</span>}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-sm text-muted-foreground">
        Confidentialité :{" "}
        <span className="text-foreground">{project.visibility === "confidential" ? "Confidentiel" : "Standard"}</span>
      </p>

      {project.start_date && (
        <p className="text-sm text-muted-foreground">
          Début : <span className="text-foreground">{new Date(project.start_date).toLocaleDateString("fr-FR")}</span>
        </p>
      )}
    </div>
  );
}
