"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronRight, Flag, Trash2 } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { createClient } from "@/lib/supabase/client";
import type { ProfileRow } from "@/lib/crm/queries";
import {
  getChildTasks,
  getTaskComments,
  getTaskDocuments,
  getUnattachedProjectDocuments,
  getTaskDependencies,
  getTaskBlockers,
  getTaskActivity,
  getTaskMembers,
  getTaskCustomValues,
  type ClientProjectActivityEntry,
} from "@/lib/client-projects/queries";

type TaskDependencies = Awaited<ReturnType<typeof getTaskDependencies>>;
import {
  CLIENT_TASK_STATUS_LABELS,
  PRIORITY_LABELS,
  isTaskOverdue,
  type ClientProjectCustomField,
  type ClientProjectDocument,
  type ClientProjectSection,
  type ClientProjectTask,
  type ClientProjectTaskComment,
  type ClientProjectTaskCustomValue,
  type ClientProjectTaskMember,
  type ClientProjectBlocker,
  type ClientTaskStatus,
  type Priority,
} from "@/lib/client-projects/types";
import { ClientTaskStatusBadge } from "@/lib/client-projects/badges";
import { setClientTaskStatus, updateClientProjectTask, deleteClientProjectTask } from "@/lib/client-projects/actions";
import { TaskCommentsPanel } from "./task-comments-panel";
import { TaskDocumentsPanel } from "./task-documents-panel";
import { TaskRelationsPanel } from "./task-relations-panel";
import { TaskParticipantsPanel } from "./task-participants-panel";
import { TaskCustomFieldsPanel } from "./task-custom-fields-panel";
import { StartTaskButton } from "@/components/productivity/start-task-button";
import { getMyProductivityLink, getSourceTimeSummary, type SourceTimeSummary } from "@/lib/productivity/links";

function formatTrackedDuration(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.round((totalSeconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

const ACTIVITY_LABELS: Record<string, string> = {
  task_created: "a créé la tâche",
  task_completed: "a marqué la tâche comme terminée",
  task_status_changed: "a changé le statut",
  document_added: "a ajouté un document",
  comment_added: "a commenté",
  mention: "a mentionné un collègue",
  dependency_created: "a créé une dépendance",
  dependency_removed: "a supprimé une dépendance",
  blocker_declared: "a déclaré un blocage",
  blocker_resolved: "a résolu un blocage",
  blocker_status_changed: "a changé le statut d'un blocage",
  task_dependency_blocked: "la tâche a été bloquée automatiquement par une dépendance",
  task_dependency_unblocked: "la tâche a été débloquée automatiquement",
  dependency_reopened: "une dépendance a été rouverte",
  task_force_started: "a forcé le démarrage de la tâche",
  dependency_cancelled_decision: "a statué sur une dépendance annulée",
};

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

const TASK_SHEET_TABS = ["apercu", "sous-taches", "discussion", "documents", "relations", "historique"] as const;
type TaskSheetTab = (typeof TASK_SHEET_TABS)[number];

function tabStorageKey(taskId: string) {
  return `task-sheet-tab:${taskId}`;
}
function discussionSeenKey(taskId: string) {
  return `task-discussion-seen:${taskId}`;
}

export function TaskDetailSheet({
  taskId,
  projectId,
  projectName,
  sections,
  allTasks,
  customFields = [],
  profiles,
  currentUserId,
  initialTab,
  onOpenChange,
  onNavigate,
}: {
  taskId: string | null;
  projectId: string;
  projectName: string;
  sections: ClientProjectSection[];
  allTasks: ClientProjectTask[];
  customFields?: ClientProjectCustomField[];
  profiles: ProfileRow[];
  currentUserId: string | null;
  initialTab?: TaskSheetTab;
  onOpenChange: (open: boolean) => void;
  onNavigate: (taskId: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<TaskSheetTab>("apercu");
  const [task, setTask] = useState<ClientProjectTask | null>(null);
  const [children, setChildren] = useState<ClientProjectTask[]>([]);
  const [comments, setComments] = useState<ClientProjectTaskComment[]>([]);
  const [documents, setDocuments] = useState<ClientProjectDocument[]>([]);
  const [unattached, setUnattached] = useState<ClientProjectDocument[]>([]);
  const [dependencies, setDependencies] = useState<TaskDependencies>({ blockedBy: [], blocks: [] });
  const [blockers, setBlockers] = useState<ClientProjectBlocker[]>([]);
  const [activity, setActivity] = useState<ClientProjectActivityEntry[]>([]);
  const [members, setMembers] = useState<ClientProjectTaskMember[]>([]);
  const [customValues, setCustomValues] = useState<ClientProjectTaskCustomValue[]>([]);
  const [productivityTaskId, setProductivityTaskId] = useState<string | null>(null);
  const [timeSummary, setTimeSummary] = useState<SourceTimeSummary | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [validationCriteria, setValidationCriteria] = useState("");

  const loadAll = useCallback(async () => {
    if (!taskId) return;
    setLoading(true);
    const supabase = createClient();

    const [t, kids, cmts, docs, unatt, deps, blks, act, mems, cvals, link, tSummary] = await Promise.all([
      supabase
        .from("client_project_tasks")
        .select(
          "id, workspace_id, project_id, section_id, parent_task_id, title, description, validation_criteria, depth, status, priority, assignee_user_id, created_by, start_date, due_date, completed_at, position, weight, created_at, updated_at, dependency_blocked, needs_dependency_review, force_started_at, force_started_by, force_start_reason, assignee:profiles!client_project_tasks_assignee_user_id_fkey(id, full_name, email, avatar_url), project:client_projects(id, name)"
        )
        .eq("id", taskId)
        .maybeSingle(),
      getChildTasks(supabase, taskId),
      getTaskComments(supabase, taskId),
      getTaskDocuments(supabase, taskId),
      getUnattachedProjectDocuments(supabase, projectId),
      getTaskDependencies(supabase, taskId),
      getTaskBlockers(supabase, taskId),
      getTaskActivity(supabase, taskId),
      getTaskMembers(supabase, taskId),
      getTaskCustomValues(supabase, taskId),
      getMyProductivityLink("client_project_task", taskId),
      getSourceTimeSummary("client_project_task", taskId),
    ]);

    const rawTask = t.data as unknown as Record<string, unknown> | null;
    const normalized: ClientProjectTask | null = rawTask
      ? ({
          ...rawTask,
          assignee: Array.isArray(rawTask.assignee) ? (rawTask.assignee[0] ?? null) : rawTask.assignee,
          project: Array.isArray(rawTask.project) ? (rawTask.project[0] ?? null) : rawTask.project,
        } as unknown as ClientProjectTask)
      : null;

    setTask(normalized);
    setTitle(normalized?.title ?? "");
    setDescription(normalized?.description ?? "");
    setValidationCriteria(normalized?.validation_criteria ?? "");
    setChildren(kids);
    setComments(cmts);
    setDocuments(docs);
    setUnattached(unatt);
    setDependencies(deps);
    setBlockers(blks);
    setActivity(act);
    setMembers(mems);
    setCustomValues(cvals);
    setProductivityTaskId(link?.id ?? null);
    setTimeSummary("error" in tSummary ? null : tSummary);
    setLoading(false);
  }, [taskId, projectId]);

  useEffect(() => {
    if (taskId) loadAll();
  }, [taskId, loadAll]);

  // Ouverture depuis la liste générale : reprend le dernier onglet consulté pour
  // CETTE tâche. Ouverture depuis une mention (initialTab fourni) : force Discussion.
  useEffect(() => {
    if (!taskId) return;
    if (initialTab) {
      setActiveTab(initialTab);
      return;
    }
    const stored = typeof window !== "undefined" ? window.sessionStorage.getItem(tabStorageKey(taskId)) : null;
    setActiveTab((stored as TaskSheetTab) ?? "apercu");
  }, [taskId, initialTab]);

  function handleTabChange(value: string) {
    const tab = value as TaskSheetTab;
    setActiveTab(tab);
    if (taskId) window.sessionStorage.setItem(tabStorageKey(taskId), tab);
    if (tab === "discussion" && taskId) window.localStorage.setItem(discussionSeenKey(taskId), new Date().toISOString());
  }

  if (!taskId) return null;

  const parentTask = task?.parent_task_id ? allTasks.find((t) => t.id === task.parent_task_id) : null;
  const section = task?.section_id ? sections.find((s) => s.id === task.section_id) : null;
  const overdue = task ? isTaskOverdue(task.due_date, task.status) : false;
  const otherProjectTasks = allTasks.filter((t) => t.id !== taskId);
  const lastCommentAt = comments.length > 0 ? comments[comments.length - 1].created_at : null;
  const discussionSeenAt = taskId && typeof window !== "undefined" ? window.localStorage.getItem(discussionSeenKey(taskId)) : null;
  const hasNewComments = !!lastCommentAt && activeTab !== "discussion" && (!discussionSeenAt || lastCommentAt > discussionSeenAt);

  function handleSave() {
    if (!task) return;
    const fd = new FormData();
    fd.set("id", task.id);
    fd.set("title", title);
    fd.set("description", description);
    fd.set("validationCriteria", validationCriteria);
    fd.set("priority", task.priority);
    if (task.assignee_user_id) fd.set("assigneeUserId", task.assignee_user_id);
    if (task.start_date) fd.set("startDate", task.start_date);
    if (task.due_date) fd.set("dueDate", task.due_date);
    startTransition(async () => {
      const result = await updateClientProjectTask(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Tâche mise à jour.");
      router.refresh();
      loadAll();
    });
  }

  function patchField(patch: Partial<Pick<ClientProjectTask, "priority" | "assignee_user_id" | "start_date" | "due_date">>) {
    if (!task) return;
    const fd = new FormData();
    fd.set("id", task.id);
    fd.set("title", task.title);
    fd.set("description", task.description ?? "");
    fd.set("validationCriteria", task.validation_criteria ?? "");
    fd.set("priority", patch.priority ?? task.priority);
    const assignee = "assignee_user_id" in patch ? patch.assignee_user_id : task.assignee_user_id;
    if (assignee) fd.set("assigneeUserId", assignee);
    const start = "start_date" in patch ? patch.start_date : task.start_date;
    if (start) fd.set("startDate", start);
    const due = "due_date" in patch ? patch.due_date : task.due_date;
    if (due) fd.set("dueDate", due);
    startTransition(async () => {
      const result = await updateClientProjectTask(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      router.refresh();
      loadAll();
    });
  }

  function handleStatusChange(status: string) {
    if (!task) return;
    const fd = new FormData();
    fd.set("id", task.id);
    fd.set("status", status);
    startTransition(async () => {
      const result = await setClientTaskStatus(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      router.refresh();
      loadAll();
    });
  }

  function handleDelete() {
    if (!task) return;
    const fd = new FormData();
    fd.set("id", task.id);
    startTransition(async () => {
      const result = await deleteClientProjectTask(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Tâche supprimée.");
      router.refresh();
      onOpenChange(false);
    });
  }

  return (
    <Sheet open={!!taskId} onOpenChange={onOpenChange}>
      <SheetContent
        className="w-full overflow-y-auto sm:w-[85vw] sm:max-w-none lg:w-[min(760px,65vw)]"
        side="right"
      >
        {loading && !task ? (
          <div className="p-6 text-sm text-muted-foreground">Chargement...</div>
        ) : task ? (
          <>
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                <span>{projectName}</span>
                {section && (
                  <>
                    <ChevronRight className="size-3" />
                    <span>{section.name}</span>
                  </>
                )}
                {parentTask && (
                  <>
                    <ChevronRight className="size-3" />
                    <button type="button" onClick={() => onNavigate(parentTask.id)} className="hover:underline">
                      {parentTask.title}
                    </button>
                  </>
                )}
                <ChevronRight className="size-3" />
                <span className="font-medium text-foreground">{task.title}</span>
              </div>
              <SheetTitle className="sr-only">{task.title}</SheetTitle>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={handleSave}
                className="border-none px-0 text-xl font-heading font-medium shadow-none focus-visible:ring-0"
              />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Select value={task.status} onValueChange={(v) => v && handleStatusChange(v)} disabled={isPending}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="Statut">
                      {(value: string | null) => CLIENT_TASK_STATUS_LABELS[(value as ClientTaskStatus) ?? "todo"]}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CLIENT_TASK_STATUS_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={task.priority} onValueChange={(v) => v && patchField({ priority: v as Priority })} disabled={isPending}>
                  <SelectTrigger className="w-36">
                    <SelectValue placeholder="Priorité">
                      {(value: string | null) => PRIORITY_LABELS[(value as Priority) ?? "normal"]}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={task.assignee_user_id ?? "none"}
                  onValueChange={(v) => patchField({ assignee_user_id: v === "none" ? null : v })}
                  disabled={isPending}
                >
                  <SelectTrigger className="w-48">
                    <SelectValue placeholder="Non assignée">
                      {(value: string | null) => {
                        if (!value || value === "none") return "Non assignée";
                        const p = profiles.find((pr) => pr.id === value);
                        return p ? p.full_name || p.email : "Non assignée";
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Non assignée</SelectItem>
                    {profiles.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.full_name || p.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {task.status !== "done" && (
                  <StartTaskButton
                    sourceType="client_project_task"
                    sourceId={task.id}
                    title={task.title}
                    dueDate={task.due_date}
                    initialProductivityTaskId={productivityTaskId}
                  />
                )}
              </div>
              {timeSummary && timeSummary.totalSeconds > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
                  <span>
                    Temps Productivity : <span className="font-medium text-foreground">{formatTrackedDuration(timeSummary.totalSeconds)}</span>
                  </span>
                  {timeSummary.byUser.length > 1 &&
                    timeSummary.byUser.map((u) => (
                      <span key={u.userId} className="rounded-full border border-border px-2 py-0.5">
                        {u.name} · {formatTrackedDuration(u.seconds)}
                      </span>
                    ))}
                </div>
              )}
            </SheetHeader>

            <div className="px-4 pb-6">
              <Tabs value={activeTab} onValueChange={(v) => v && handleTabChange(v)}>
                <div className="overflow-x-auto">
                  <TabsList>
                    <TabsTrigger value="apercu">Détails</TabsTrigger>
                    <TabsTrigger value="sous-taches">Sous-tâches ({children.length})</TabsTrigger>
                    <TabsTrigger value="discussion" className="gap-1.5">
                      Discussion · {comments.length}
                      {hasNewComments && (
                        <span className="rounded-full bg-accent-orange px-1.5 py-0.5 text-[10px] font-medium text-white">
                          Nouveau
                        </span>
                      )}
                    </TabsTrigger>
                    <TabsTrigger value="documents">Documents ({documents.length})</TabsTrigger>
                    <TabsTrigger value="relations">Dépendances & blocages</TabsTrigger>
                    <TabsTrigger value="historique">Activité</TabsTrigger>
                  </TabsList>
                </div>

                <TabsContent value="apercu" className="space-y-5 pt-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="td-start">Date de début</Label>
                      <Input
                        id="td-start"
                        type="date"
                        value={task.start_date ?? ""}
                        onChange={(e) => setTask({ ...task, start_date: e.target.value || null })}
                        onBlur={() => patchField({ start_date: task.start_date })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="td-due">Deadline</Label>
                      <Input
                        id="td-due"
                        type="date"
                        value={task.due_date ?? ""}
                        onChange={(e) => setTask({ ...task, due_date: e.target.value || null })}
                        onBlur={() => patchField({ due_date: task.due_date })}
                      />
                      {overdue && <p className="text-xs text-destructive">En retard</p>}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="td-description">Description</Label>
                    <p className="text-xs text-muted-foreground">
                      Contexte, objectif, résultat attendu, consignes. Formatage simple : paragraphes, listes, liens.
                    </p>
                    <Textarea
                      id="td-description"
                      rows={8}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      onBlur={handleSave}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="td-criteria">Critères de validation (facultatif)</Label>
                    <p className="text-xs text-muted-foreground">Une ligne = un critère, affiché sous forme de checklist.</p>
                    <Textarea
                      id="td-criteria"
                      rows={4}
                      placeholder={"Ex.\nMaquette validée par le client\nTests de rendu mobile OK"}
                      value={validationCriteria}
                      onChange={(e) => setValidationCriteria(e.target.value)}
                      onBlur={handleSave}
                    />
                    {validationCriteria.trim() && (
                      <ul className="space-y-1 pt-1">
                        {validationCriteria
                          .split("\n")
                          .map((line) => line.trim())
                          .filter(Boolean)
                          .map((line, i) => (
                            <li key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                              <span className="size-3.5 shrink-0 rounded-sm border border-border" />
                              {line}
                            </li>
                          ))}
                      </ul>
                    )}
                  </div>

                  <TaskParticipantsPanel
                    taskId={task.id}
                    projectId={projectId}
                    members={members}
                    profiles={profiles}
                    onChanged={loadAll}
                  />

                  <TaskCustomFieldsPanel
                    taskId={task.id}
                    projectId={projectId}
                    fields={customFields}
                    values={customValues}
                    profiles={profiles}
                    onChanged={loadAll}
                  />
                </TabsContent>

                <TabsContent value="sous-taches" className="space-y-1.5 pt-4">
                  {children.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucune sous-tâche.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {children.map((child) => (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => onNavigate(child.id)}
                          className="flex w-full items-center justify-between rounded-md border border-border px-3 py-2 text-left text-sm hover:bg-surface-subtle"
                        >
                          <span className="truncate">{child.title}</span>
                          <ClientTaskStatusBadge status={child.status} />
                        </button>
                      ))}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="relations" className="pt-4">
                  <TaskRelationsPanel
                    taskId={task.id}
                    projectId={projectId}
                    dependencyBlocked={task.dependency_blocked}
                    blockedBy={dependencies.blockedBy}
                    blocks={dependencies.blocks}
                    blockers={blockers}
                    otherProjectTasks={otherProjectTasks}
                    onChanged={loadAll}
                    onOpenTask={onNavigate}
                  />
                </TabsContent>

                <TabsContent value="documents" className="pt-4">
                  <TaskDocumentsPanel
                    taskId={task.id}
                    projectId={projectId}
                    documents={documents}
                    unattachedProjectDocuments={unattached}
                    onChanged={loadAll}
                  />
                </TabsContent>

                <TabsContent value="discussion" className="pt-4">
                  <TaskCommentsPanel
                    taskId={task.id}
                    projectId={projectId}
                    comments={comments}
                    profiles={profiles}
                    currentUserId={currentUserId}
                    onChanged={loadAll}
                  />
                </TabsContent>

                <TabsContent value="historique" className="pt-4">
                  {activity.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucune activité enregistrée.</p>
                  ) : (
                    <ul className="space-y-2">
                      {activity.map((entry) => (
                        <li key={entry.id} className="flex items-start gap-2 text-sm">
                          <Avatar className="mt-0.5 size-6 shrink-0">
                            <AvatarFallback className="bg-surface-subtle text-[10px]">
                              {initials(entry.actor?.full_name || entry.actor?.email || "?")}
                            </AvatarFallback>
                          </Avatar>
                          <p className="text-muted-foreground">
                            <span className="font-medium text-foreground">{entry.actor?.full_name || entry.actor?.email || "?"}</span>{" "}
                            {ACTIVITY_LABELS[entry.event_type] ?? entry.event_type}
                            {entry.new_value && <span className="text-foreground"> — {entry.new_value}</span>}
                            <span className="ml-1 text-xs">· {formatDateTime(entry.created_at)}</span>
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </TabsContent>
              </Tabs>
            </div>

            <div className="flex justify-end border-t border-border px-4 py-3">
              <AlertDialog>
                <AlertDialogTrigger
                  render={
                    <Button variant="ghost" size="sm" className="text-destructive">
                      <Trash2 className="size-4" />
                      Supprimer la tâche
                    </Button>
                  }
                />
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Supprimer la tâche « {task.title} » ?</AlertDialogTitle>
                    <AlertDialogDescription>
                      {children.length > 0
                        ? `Cette tâche a ${children.length} sous-tâche(s) qui seront également supprimées. Cette action est irréversible.`
                        : "Cette action est irréversible."}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Annuler</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDelete}>Supprimer</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </>
        ) : (
          <div className="p-6 text-sm text-muted-foreground">
            <Flag className="mb-2 size-5" />
            Tâche introuvable.
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
