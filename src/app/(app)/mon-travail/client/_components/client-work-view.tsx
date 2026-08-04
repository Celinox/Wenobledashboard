"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AtSign, CheckCircle2, Flag, ListTodo, Unlock } from "lucide-react";
import { EmptyState } from "@/components/crm/empty-state";
import { ClientProjectStatusBadge, MilestoneStatusBadge } from "@/lib/client-projects/badges";
import { daysUntil, isTaskOverdue, type ClientProject, type ClientProjectDocument, type ClientProjectMilestone } from "@/lib/client-projects/types";
import type { ClientTaskBreadcrumb } from "@/lib/client-projects/queries";
import type { ProfileRow } from "@/lib/crm/queries";
import { ClientTaskCard } from "./client-task-card";
import { TaskDetailSheet } from "../../../projets-clients/projets/[id]/_components/task-detail-sheet";

function startOfDay(d: Date) {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

type MentionedComment = {
  id: string;
  task_id: string;
  project_id: string;
  content: string;
  created_at: string;
  author: { id: string; full_name: string | null; email: string | null } | null;
  task: { id: string; title: string } | null;
};

type UnblockedTask = { id: string; title: string; status: string; assignee_user_id: string | null; project: { id: string; name: string } | null };

export function ClientWorkView({
  tasks,
  ownedProjects,
  profiles,
  currentUserId,
  mentionedComments,
  unblockedTasks,
  myMilestones,
  documentsToValidate,
}: {
  tasks: ClientTaskBreadcrumb[];
  ownedProjects: ClientProject[];
  profiles: ProfileRow[];
  currentUserId: string;
  mentionedComments: MentionedComment[];
  unblockedTasks: UnblockedTask[];
  myMilestones: (ClientProjectMilestone & { project: { id: string; name: string } | null })[];
  documentsToValidate: ClientProjectDocument[];
}) {
  const today = startOfDay(new Date());
  const [openContext, setOpenContext] = useState<{
    taskId: string;
    projectId: string;
    projectName: string;
    initialTab?: "discussion";
  } | null>(null);

  function openBreadcrumbTask(t: ClientTaskBreadcrumb) {
    setOpenContext({ taskId: t.id, projectId: t.project_id, projectName: t.project?.name ?? "" });
  }
  function openUnblockedTask(t: UnblockedTask) {
    setOpenContext({ taskId: t.id, projectId: t.project?.id ?? "", projectName: t.project?.name ?? "" });
  }
  function openMentionedTask(c: MentionedComment) {
    if (!c.task) return;
    setOpenContext({ taskId: c.task.id, projectId: c.project_id, projectName: "", initialTab: "discussion" });
  }
  function navigateWithinSheet(taskId: string) {
    setOpenContext((prev) => (prev ? { ...prev, taskId } : prev));
  }

  const buckets = useMemo(() => {
    const overdue: ClientTaskBreadcrumb[] = [];
    const dueToday: ClientTaskBreadcrumb[] = [];
    const waitingClient: ClientTaskBreadcrumb[] = [];
    const blocked: ClientTaskBreadcrumb[] = [];
    const inProgress: ClientTaskBreadcrumb[] = [];
    const thisWeek: ClientTaskBreadcrumb[] = [];

    for (const t of tasks) {
      if (t.status === "blocked" || t.dependency_blocked) {
        blocked.push(t);
        continue;
      }
      if (t.status === "waiting_client") {
        waitingClient.push(t);
        continue;
      }
      if (isTaskOverdue(t.due_date, t.status)) {
        overdue.push(t);
        continue;
      }
      if (t.due_date && startOfDay(new Date(t.due_date)).getTime() === today.getTime()) {
        dueToday.push(t);
        continue;
      }
      if (t.status === "in_progress" || t.status === "in_review") {
        inProgress.push(t);
        continue;
      }
      const remaining = daysUntil(t.due_date);
      if (remaining !== null && remaining > 0 && remaining <= 7) {
        thisWeek.push(t);
      }
    }
    return { overdue, dueToday, waitingClient, blocked, inProgress, thisWeek };
  }, [tasks, today]);

  const isEmpty =
    buckets.overdue.length === 0 &&
    buckets.dueToday.length === 0 &&
    buckets.waitingClient.length === 0 &&
    buckets.blocked.length === 0 &&
    buckets.inProgress.length === 0 &&
    buckets.thisWeek.length === 0;

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Mon travail client</h1>
        <p className="text-sm text-muted-foreground">
          {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} ·{" "}
          {tasks.length} tâche{tasks.length !== 1 ? "s" : ""} de projet{tasks.length !== 1 ? "s" : ""} client
          {tasks.length !== 1 ? "s" : ""} assignée{tasks.length !== 1 ? "s" : ""}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-md border border-border p-3">
          <p className="text-2xl font-bold text-foreground">{buckets.inProgress.length}</p>
          <p className="text-xs text-muted-foreground">En cours</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className="text-2xl font-bold text-foreground">{buckets.dueToday.length}</p>
          <p className="text-xs text-muted-foreground">Aujourd&apos;hui</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className={`text-2xl font-bold ${buckets.overdue.length > 0 ? "text-destructive" : "text-foreground"}`}>
            {buckets.overdue.length}
          </p>
          <p className="text-xs text-muted-foreground">En retard</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className={`text-2xl font-bold ${buckets.blocked.length > 0 ? "text-destructive" : "text-foreground"}`}>
            {buckets.blocked.length}
          </p>
          <p className="text-xs text-muted-foreground">Bloquées</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className="text-2xl font-bold text-foreground">{ownedProjects.length}</p>
          <p className="text-xs text-muted-foreground">Projets sous ma responsabilité</p>
        </div>
      </div>

      {isEmpty &&
      ownedProjects.length === 0 &&
      myMilestones.length === 0 &&
      mentionedComments.length === 0 &&
      documentsToValidate.length === 0 &&
      unblockedTasks.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title="Tout est à jour"
          description="Aucune tâche de projet client n'attire ton attention pour le moment."
        />
      ) : (
        <div className="space-y-6">
          {buckets.overdue.length > 0 && (
            <Section title="En retard" count={buckets.overdue.length} tone="danger">
              {buckets.overdue.map((t) => (
                <ClientTaskCard key={t.id} task={t} onOpenTask={() => openBreadcrumbTask(t)} />
              ))}
            </Section>
          )}

          {unblockedTasks.length > 0 && (
            <Section title="Dépendances désormais débloquées" count={unblockedTasks.length}>
              {unblockedTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => openUnblockedTask(t)}
                  className="flex w-full items-center gap-2 rounded-md border border-border p-3 text-left text-sm hover:bg-surface-subtle"
                >
                  <Unlock className="size-4 shrink-0 text-accent-orange" />
                  <span className="min-w-0 flex-1 truncate">
                    {t.title}
                    {t.project && <span className="ml-1 text-xs text-muted-foreground">· {t.project.name}</span>}
                  </span>
                </button>
              ))}
            </Section>
          )}

          <Section title="Aujourd'hui" count={buckets.dueToday.length}>
            {buckets.dueToday.length > 0 ? (
              buckets.dueToday.map((t) => <ClientTaskCard key={t.id} task={t} onOpenTask={() => openBreadcrumbTask(t)} />)
            ) : (
              <p className="text-sm text-muted-foreground">Aucune tâche prévue aujourd&apos;hui.</p>
            )}
          </Section>

          <Section title="En cours" count={buckets.inProgress.length}>
            {buckets.inProgress.length > 0 ? (
              buckets.inProgress.map((t) => <ClientTaskCard key={t.id} task={t} onOpenTask={() => openBreadcrumbTask(t)} />)
            ) : (
              <p className="text-sm text-muted-foreground">Aucune tâche en cours.</p>
            )}
          </Section>

          {buckets.waitingClient.length > 0 && (
            <Section title="En attente client" count={buckets.waitingClient.length}>
              {buckets.waitingClient.map((t) => (
                <ClientTaskCard key={t.id} task={t} onOpenTask={() => openBreadcrumbTask(t)} />
              ))}
            </Section>
          )}

          {buckets.blocked.length > 0 && (
            <Section title="Bloquées" count={buckets.blocked.length} tone="danger">
              {buckets.blocked.map((t) => (
                <ClientTaskCard key={t.id} task={t} onOpenTask={() => openBreadcrumbTask(t)} />
              ))}
            </Section>
          )}

          {buckets.thisWeek.length > 0 && (
            <Section title="Cette semaine" count={buckets.thisWeek.length}>
              {buckets.thisWeek.map((t) => (
                <ClientTaskCard key={t.id} task={t} onOpenTask={() => openBreadcrumbTask(t)} />
              ))}
            </Section>
          )}

          {myMilestones.length > 0 && (
            <Section title="Jalons dont je suis responsable" count={myMilestones.length}>
              {myMilestones.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2 rounded-md border border-accent-purple/30 bg-accent-purple/5 p-3 text-sm">
                  <div className="flex min-w-0 items-center gap-2">
                    <Flag className="size-4 shrink-0 text-accent-purple" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{m.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {m.project?.name}
                        {m.due_date && ` · cible ${new Date(m.due_date).toLocaleDateString("fr-FR")}`}
                      </p>
                    </div>
                  </div>
                  <MilestoneStatusBadge status={m.status} />
                </div>
              ))}
            </Section>
          )}

          {mentionedComments.length > 0 && (
            <Section title="Commentaires où je suis mentionné" count={mentionedComments.length}>
              {mentionedComments.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openMentionedTask(c)}
                  className="flex w-full items-start gap-2 rounded-md border border-border p-3 text-left text-sm hover:bg-surface-subtle"
                >
                  <AtSign className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate">
                      <span className="font-medium">{c.author?.full_name || c.author?.email || "?"}</span>
                      {c.task && <span className="text-muted-foreground"> sur « {c.task.title} »</span>}
                    </p>
                    <p className="truncate text-muted-foreground">{c.content}</p>
                  </div>
                </button>
              ))}
            </Section>
          )}

          {documentsToValidate.length > 0 && (
            <Section title="Documents à valider" count={documentsToValidate.length}>
              {documentsToValidate.map((d) => (
                <div key={d.id} className="flex items-center gap-2 rounded-md border border-border p-3 text-sm">
                  <CheckCircle2 className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{d.name}</span>
                </div>
              ))}
            </Section>
          )}

          <Section title="Projets dont je suis responsable" count={ownedProjects.length}>
            {ownedProjects.length > 0 ? (
              <div className="space-y-2">
                {ownedProjects.map((p) => (
                  <Link
                    key={p.id}
                    href={`/projets-clients/projets/${p.id}`}
                    className="flex items-center justify-between rounded-md border border-border p-3 hover:bg-surface-subtle"
                  >
                    <span className="text-sm font-medium">{p.name}</span>
                    <ClientProjectStatusBadge status={p.status} />
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Tu n&apos;es responsable d&apos;aucun projet client actif pour le moment.</p>
            )}
          </Section>
        </div>
      )}

      {openContext && (
        <TaskDetailSheet
          taskId={openContext.taskId}
          projectId={openContext.projectId}
          projectName={openContext.projectName}
          sections={[]}
          allTasks={[]}
          profiles={profiles}
          currentUserId={currentUserId}
          initialTab={openContext.initialTab}
          onOpenChange={(open) => !open && setOpenContext(null)}
          onNavigate={navigateWithinSheet}
        />
      )}
    </div>
  );
}

function Section({
  title,
  count,
  tone,
  children,
}: {
  title: string;
  count: number;
  tone?: "danger";
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium text-foreground">
        {title} <span className={tone === "danger" && count > 0 ? "text-destructive" : "text-muted-foreground"}>({count})</span>
      </h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}
