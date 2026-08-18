"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronRight, GripVertical, MoreHorizontal } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ProfileRow } from "@/lib/crm/queries";
import { ClientTaskStatusBadge, PriorityBadge, TaskAlerts, BlockerIndicator, DependencyBlockedIndicator } from "@/lib/client-projects/badges";
import {
  CLIENT_TASK_STATUS_LABELS,
  PRIORITY_LABELS,
  formatHumanDeadline,
  isTaskOverdue,
  type ClientProjectBlocker,
  type ClientProjectSection,
  type ClientProjectTask,
  type ClientProjectTaskMember,
  type Priority,
} from "@/lib/client-projects/types";
import {
  convertToSubtask,
  moveTaskToSection,
  promoteTaskOneLevel,
  reorderTasks,
  rescheduleClientProjectTask,
  setClientTaskStatus,
  updateClientProjectTask,
} from "@/lib/client-projects/actions";
import { CreateClientTaskDialog } from "./create-task-dialog";
import { useTaskListDisplay } from "./task-list-display-context";
import { useTaskCustomFieldsList } from "./task-custom-fields-list-context";

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

// Empêche un clic sur un contrôle interne (statut, menu, poignée, avatar) de
// déclencher également l'ouverture de la tâche portée par la ligne entière.
function stop(e: React.SyntheticEvent) {
  e.stopPropagation();
}

export function TaskNode({
  task,
  childrenByParent,
  profiles,
  projectId,
  onOpenTask,
  sections = [],
  allTasks = [],
  blockersByTaskId,
  membersByTaskId,
}: {
  task: ClientProjectTask;
  childrenByParent: Map<string, ClientProjectTask[]>;
  profiles: ProfileRow[];
  projectId: string;
  onOpenTask: (taskId: string) => void;
  sections?: ClientProjectSection[];
  allTasks?: ClientProjectTask[];
  blockersByTaskId?: Map<string, ClientProjectBlocker[]>;
  membersByTaskId?: Map<string, ClientProjectTaskMember[]>;
}) {
  const [expanded, setExpanded] = useState(true);
  const [editingDeadline, setEditingDeadline] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const { density, columns } = useTaskListDisplay();
  const visibleCustomFieldValues = useTaskCustomFieldsList(task.id);

  const children = childrenByParent.get(task.id) ?? [];
  const done = children.filter((c) => c.status === "done").length;
  const blockers = blockersByTaskId?.get(task.id) ?? [];
  const members = membersByTaskId?.get(task.id) ?? [];
  const isBlocked = task.status === "blocked";
  const isVisuallyBlocked = isBlocked || task.dependency_blocked;
  const overdue = isTaskOverdue(task.due_date, task.status);
  const deadlineLabel = formatHumanDeadline(task.due_date, task.status);
  const section = task.section_id ? sections.find((s) => s.id === task.section_id) : null;
  const compact = density === "compact";

  function handleStatusChange(status: string) {
    const formData = new FormData();
    formData.set("id", task.id);
    formData.set("status", status);
    startTransition(async () => {
      const result = await setClientTaskStatus(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  function handleAssigneeChange(userId: string) {
    const fd = new FormData();
    fd.set("id", task.id);
    fd.set("title", task.title);
    fd.set("description", task.description ?? "");
    fd.set("priority", task.priority);
    if (userId !== "none") fd.set("assigneeUserId", userId);
    if (task.start_date) fd.set("startDate", task.start_date);
    if (task.due_date) fd.set("dueDate", task.due_date);
    startTransition(async () => {
      const result = await updateClientProjectTask(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  function handlePriorityChange(priority: string) {
    const fd = new FormData();
    fd.set("id", task.id);
    fd.set("title", task.title);
    fd.set("description", task.description ?? "");
    fd.set("priority", priority);
    if (task.assignee_user_id) fd.set("assigneeUserId", task.assignee_user_id);
    if (task.start_date) fd.set("startDate", task.start_date);
    if (task.due_date) fd.set("dueDate", task.due_date);
    startTransition(async () => {
      const result = await updateClientProjectTask(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  function handleDeadlineChange(date: string) {
    const fd = new FormData();
    fd.set("id", task.id);
    fd.set("dueDate", date);
    startTransition(async () => {
      const result = await rescheduleClientProjectTask(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setEditingDeadline(false);
      router.refresh();
    });
  }

  function handleMoveToSection(sectionId: string) {
    const fd = new FormData();
    fd.set("id", task.id);
    if (sectionId !== "none") fd.set("sectionId", sectionId);
    startTransition(async () => {
      const result = await moveTaskToSection(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function handleConvertToSubtask(newParentId: string) {
    const fd = new FormData();
    fd.set("taskId", task.id);
    fd.set("newParentId", newParentId);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await convertToSubtask(fd);
      if ("error" in result) toast.error(result.error);
      else router.refresh();
    });
  }

  function handlePromote() {
    const fd = new FormData();
    fd.set("taskId", task.id);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await promoteTaskOneLevel(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  const possibleParents = allTasks.filter((t) => t.id !== task.id && t.depth < 2);
  const visibleMembers = members.slice(0, 3);
  const extraMembersCount = members.length - visibleMembers.length;

  return (
    <div className={task.depth > 0 ? "ml-6 border-l border-border pl-3" : ""}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenTask(task.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpenTask(task.id);
          }
        }}
        className={`flex cursor-pointer items-center gap-2 rounded-md border transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          compact ? "px-2.5 py-1.5" : "px-3 py-2"
        } ${isVisuallyBlocked ? "border-destructive/30 bg-destructive/5" : "border-border"}`}
      >
        {children.length > 0 ? (
          <button
            type="button"
            onClick={(e) => {
              stop(e);
              setExpanded((v) => !v);
            }}
            className="text-muted-foreground hover:text-foreground"
          >
            {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          </button>
        ) : (
          <span className="w-4" />
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <p className="truncate text-sm font-medium text-foreground">{task.title}</p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {columns.section && section && <span>{section.name}</span>}
            {columns.dueDate && deadlineLabel && (
              <span
                role="button"
                tabIndex={0}
                onClick={stop}
                onKeyDown={stop}
                className={overdue ? "text-destructive" : undefined}
              >
                {editingDeadline ? (
                  <input
                    type="date"
                    autoFocus
                    defaultValue={task.due_date ?? ""}
                    onBlur={(e) => (e.target.value ? handleDeadlineChange(e.target.value) : setEditingDeadline(false))}
                    className="rounded border border-input bg-background px-1 py-0.5 text-xs"
                  />
                ) : (
                  <button type="button" onClick={() => setEditingDeadline(true)} className="hover:underline">
                    {deadlineLabel}
                  </button>
                )}
              </span>
            )}
            {!compact && columns.progress && children.length > 0 && (
              <span>
                {done} sous-tâche{children.length !== 1 ? "s" : ""} terminée{done !== 1 ? "s" : ""} sur {children.length}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <ClientTaskStatusBadge status={task.status} />
            <TaskAlerts status={task.status} dueDate={task.due_date} hasCriticalBlocker={blockers.some((b) => b.severity === "critical")} />
            {visibleCustomFieldValues.map(({ field, display }) => (
              <span key={field.id} className="rounded-full border border-border bg-surface-subtle px-2 py-0.5 text-xs text-muted-foreground">
                {field.name} : {display}
              </span>
            ))}
          </div>
          {isBlocked && <BlockerIndicator cause={blockers[0]?.title} />}
          {task.dependency_blocked && <DependencyBlockedIndicator />}
          {task.needs_dependency_review && (
            <p className="text-xs font-medium text-destructive">À revoir : une dépendance a été rouverte</p>
          )}
        </div>

        {columns.participants && members.length > 0 && (
          <div className="flex -space-x-2" title={members.map((m) => m.user?.full_name || m.user?.email || "?").join(", ")}>
            {visibleMembers.map((m) => (
              <Avatar key={m.id} size="sm" className="ring-2 ring-background">
                {m.user?.avatar_url && <AvatarImage src={m.user.avatar_url} alt="" />}
                <AvatarFallback className="bg-accent-purple text-[10px] text-white">
                  {initials(m.user?.full_name || m.user?.email || "?")}
                </AvatarFallback>
              </Avatar>
            ))}
            {extraMembersCount > 0 && (
              <div className="flex size-7 items-center justify-center rounded-full bg-muted text-[10px] font-medium text-muted-foreground ring-2 ring-background">
                +{extraMembersCount}
              </div>
            )}
          </div>
        )}

        {columns.priority && (
          <div onClick={stop} onKeyDown={stop}>
            <Select value={task.priority} onValueChange={(v) => v && handlePriorityChange(v)} disabled={isPending}>
              <SelectTrigger className={compact ? "w-8 px-1" : "w-9 px-1"}>
                <SelectValue placeholder="Priorité">
                  {(value: string | null) => <PriorityBadge priority={(value as Priority) ?? "normal"} />}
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
          </div>
        )}

        <div onClick={stop} onKeyDown={stop} title={task.assignee ? task.assignee.full_name || task.assignee.email || "" : "Non attribué"}>
          <Select value={task.assignee_user_id ?? "none"} onValueChange={(v) => v && handleAssigneeChange(v)} disabled={isPending}>
            <SelectTrigger className={compact ? "w-9 px-1" : "w-40"}>
              <SelectValue placeholder="Non attribué">
                {(value: string | null) => {
                  if (!value || value === "none") {
                    return compact ? (
                      <Avatar size="sm">
                        <AvatarFallback className="bg-muted text-[10px] text-muted-foreground">?</AvatarFallback>
                      </Avatar>
                    ) : (
                      <span className="text-muted-foreground">Non attribué</span>
                    );
                  }
                  const p = profiles.find((pr) => pr.id === value);
                  const name = p ? p.full_name || p.email : "Non attribué";
                  return compact ? (
                    <Avatar size="sm">
                      {p?.avatar_url && <AvatarImage src={p.avatar_url} alt="" />}
                      <AvatarFallback className="bg-accent-orange text-[10px] text-white">{initials(name || "?")}</AvatarFallback>
                    </Avatar>
                  ) : (
                    <span className="flex items-center gap-1.5 truncate">
                      <Avatar size="sm">
                        {p?.avatar_url && <AvatarImage src={p.avatar_url} alt="" />}
                        <AvatarFallback className="bg-accent-orange text-[10px] text-white">{initials(name || "?")}</AvatarFallback>
                      </Avatar>
                      <span className="truncate">{name}</span>
                    </span>
                  );
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Non attribué</SelectItem>
              {profiles.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.full_name || p.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div onClick={stop} onKeyDown={stop}>
          <Select value={task.status} onValueChange={(v) => v && handleStatusChange(v)} disabled={isPending}>
            <SelectTrigger className={compact ? "w-9 px-1" : "w-36"}>
              <SelectValue placeholder="Statut">
                {(value: string | null) => CLIENT_TASK_STATUS_LABELS[(value as keyof typeof CLIENT_TASK_STATUS_LABELS) ?? "todo"]}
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
        </div>

        {(sections.length > 0 || possibleParents.length > 0 || task.parent_task_id) && (
          <div onClick={stop} onKeyDown={stop}>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" disabled={isPending} />}>
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {sections.length > 0 && (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>Déplacer vers…</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      <DropdownMenuItem onClick={() => handleMoveToSection("none")}>Sans section</DropdownMenuItem>
                      {sections.map((s) => (
                        <DropdownMenuItem key={s.id} onClick={() => handleMoveToSection(s.id)}>
                          {s.name}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                )}
                {possibleParents.length > 0 && (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>Convertir en sous-tâche de…</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      {possibleParents.map((t) => (
                        <DropdownMenuItem key={t.id} onClick={() => handleConvertToSubtask(t.id)}>
                          {t.title}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                )}
                {task.parent_task_id && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={handlePromote}>Remonter d&apos;un niveau</DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      {task.depth < 2 && !compact && (
        <div className="ml-6 mt-2" onClick={stop}>
          <CreateClientTaskDialog
            projectId={projectId}
            parentTaskId={task.id}
            profiles={profiles}
            triggerLabel="Ajouter une sous-tâche"
            triggerVariant="ghost"
          />
        </div>
      )}

      {expanded && children.length > 0 && (
        <div className="mt-2">
          <SortableChildren
            projectId={projectId}
            children_={children}
            childrenByParent={childrenByParent}
            profiles={profiles}
            onOpenTask={onOpenTask}
            sections={sections}
            allTasks={allTasks}
            blockersByTaskId={blockersByTaskId}
            membersByTaskId={membersByTaskId}
          />
        </div>
      )}
    </div>
  );
}

// Glisser-déposer scopé aux sous-tâches d'un même parent (réordonnancement
// entre sœurs) — contexte dnd-kit indépendant et léger, sans conflit avec le
// DndContext global des sections/tâches de premier niveau.
function SortableChildren({
  projectId,
  children_,
  childrenByParent,
  profiles,
  onOpenTask,
  sections,
  allTasks,
  blockersByTaskId,
  membersByTaskId,
}: {
  projectId: string;
  children_: ClientProjectTask[];
  childrenByParent: Map<string, ClientProjectTask[]>;
  profiles: ProfileRow[];
  onOpenTask: (taskId: string) => void;
  sections: ClientProjectSection[];
  allTasks: ClientProjectTask[];
  blockersByTaskId?: Map<string, ClientProjectBlocker[]>;
  membersByTaskId?: Map<string, ClientProjectTaskMember[]>;
}) {
  const [order, setOrder] = useState(() => [...children_].sort((a, b) => a.position - b.position).map((c) => c.id));
  const byId = new Map(children_.map((c) => [c.id, c]));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  useEffect(() => {
    setOrder([...children_].sort((a, b) => a.position - b.position).map((c) => c.id));
  }, [children_]);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = order.indexOf(String(active.id));
    const newIndex = order.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    const newOrder = arrayMove(order, oldIndex, newIndex);
    setOrder(newOrder);

    const sectionId = byId.get(String(active.id))?.section_id ?? null;
    const updates = newOrder.map((id, index) => ({ id, sectionId, position: index }));
    reorderTasks(projectId, updates).then((result) => {
      if (result?.error) {
        toast.error(result.error);
        setOrder([...children_].sort((a, b) => a.position - b.position).map((c) => c.id));
      }
    });
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <div className="space-y-2">
          {order.map((id) => {
            const child = byId.get(id);
            if (!child) return null;
            return (
              <SortableChildRow key={id} task={child}>
                <TaskNode
                  task={child}
                  childrenByParent={childrenByParent}
                  profiles={profiles}
                  projectId={projectId}
                  onOpenTask={onOpenTask}
                  sections={sections}
                  allTasks={allTasks}
                  blockersByTaskId={blockersByTaskId}
                  membersByTaskId={membersByTaskId}
                />
              </SortableChildRow>
            );
          })}
        </div>
      </SortableContext>
    </DndContext>
  );
}

function SortableChildRow({ task, children }: { task: ClientProjectTask; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className="flex items-start gap-1"
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="mt-2.5 flex size-6 shrink-0 items-center justify-center cursor-grab touch-none text-muted-foreground hover:text-foreground active:cursor-grabbing"
        title="Glisser pour réordonner"
      >
        <GripVertical className="size-4" />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
