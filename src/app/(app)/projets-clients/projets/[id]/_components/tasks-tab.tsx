"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  useDroppable,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { toast } from "sonner";
import { EmptyState } from "@/components/crm/empty-state";
import { ListTodo } from "lucide-react";
import type { ProfileRow } from "@/lib/crm/queries";
import type {
  ClientProjectBlocker,
  ClientProjectCustomField,
  ClientProjectSection,
  ClientProjectTask,
  ClientProjectTaskCustomValue,
  ClientProjectTaskMember,
} from "@/lib/client-projects/types";
import { OPEN_BLOCKER_STATUSES } from "@/lib/client-projects/types";
import { reorderSections, reorderTasks } from "@/lib/client-projects/actions";
import { sectionColor } from "@/lib/client-projects/section-colors";
import { CreateSectionDialog } from "./create-section-dialog";
import { CreateClientTaskDialog } from "./create-task-dialog";
import { SortableTaskRow } from "./sortable-task-row";
import { SortableSectionHeader } from "./sortable-section-header";
import { TaskListDisplayProvider } from "./task-list-display-context";
import { TaskListDisplayMenu } from "./task-list-display-menu";
import { CreateCustomFieldDialog } from "./create-custom-field-dialog";
import { TaskCustomFieldsListProvider } from "./task-custom-fields-list-context";

const NO_SECTION_KEY = "none";

function TaskColumn({
  columnKey,
  taskIds,
  tasksById,
  childrenByParent,
  profiles,
  projectId,
  onOpenTask,
  emptyLabel,
  sections,
  allTasks,
  blockersByTaskId,
  membersByTaskId,
}: {
  columnKey: string;
  taskIds: string[];
  tasksById: Map<string, ClientProjectTask>;
  childrenByParent: Map<string, ClientProjectTask[]>;
  profiles: ProfileRow[];
  projectId: string;
  onOpenTask: (taskId: string) => void;
  emptyLabel: string;
  sections: ClientProjectSection[];
  allTasks: ClientProjectTask[];
  blockersByTaskId: Map<string, ClientProjectBlocker[]>;
  membersByTaskId: Map<string, ClientProjectTaskMember[]>;
}) {
  const { setNodeRef } = useDroppable({ id: `column:${columnKey}` });
  return (
    <SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
      <div ref={setNodeRef} className="space-y-2">
        {taskIds.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyLabel}</p>
        ) : (
          taskIds.map((id) => {
            const task = tasksById.get(id);
            if (!task) return null;
            return (
              <SortableTaskRow
                key={id}
                task={task}
                childrenByParent={childrenByParent}
                profiles={profiles}
                projectId={projectId}
                onOpenTask={onOpenTask}
                sections={sections}
                allTasks={allTasks}
                blockersByTaskId={blockersByTaskId}
                membersByTaskId={membersByTaskId}
              />
            );
          })
        )}
      </div>
    </SortableContext>
  );
}

export function TasksTab({
  projectId,
  sections,
  tasks,
  blockers,
  taskMembers,
  customFields,
  customValues,
  profiles,
  onOpenTask,
  focusSectionId,
  onFocusSectionHandled,
}: {
  projectId: string;
  sections: ClientProjectSection[];
  tasks: ClientProjectTask[];
  blockers: ClientProjectBlocker[];
  taskMembers: ClientProjectTaskMember[];
  customFields: ClientProjectCustomField[];
  customValues: ClientProjectTaskCustomValue[];
  profiles: ProfileRow[];
  openTaskId: string | null;
  onOpenTask: (taskId: string) => void;
  focusSectionId?: string | null;
  onFocusSectionHandled?: () => void;
}) {
  const topLevelTasks = useMemo(() => tasks.filter((t) => !t.parent_task_id), [tasks]);
  const childrenByParent = useMemo(() => {
    const map = new Map<string, ClientProjectTask[]>();
    for (const task of tasks) {
      if (!task.parent_task_id) continue;
      const list = map.get(task.parent_task_id) ?? [];
      list.push(task);
      map.set(task.parent_task_id, list);
    }
    return map;
  }, [tasks]);
  const tasksById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const blockersByTaskId = useMemo(() => {
    const map = new Map<string, ClientProjectBlocker[]>();
    for (const b of blockers) {
      if (!b.task_id || !OPEN_BLOCKER_STATUSES.includes(b.status)) continue;
      const list = map.get(b.task_id) ?? [];
      list.push(b);
      map.set(b.task_id, list);
    }
    return map;
  }, [blockers]);
  const membersByTaskId = useMemo(() => {
    const map = new Map<string, ClientProjectTaskMember[]>();
    for (const m of taskMembers) {
      const list = map.get(m.task_id) ?? [];
      list.push(m);
      map.set(m.task_id, list);
    }
    return map;
  }, [taskMembers]);

  const [sectionOrder, setSectionOrder] = useState(() => sections.map((s) => s.id));
  const [columns, setColumns] = useState(() => groupTopLevel(topLevelTasks, sections));
  const sectionRefs = useRef(new Map<string, HTMLElement>());

  useEffect(() => {
    setSectionOrder(sections.map((s) => s.id));
    setColumns(groupTopLevel(topLevelTasks, sections));
  }, [sections, topLevelTasks]);

  useEffect(() => {
    if (!focusSectionId) return;
    const el = sectionRefs.current.get(focusSectionId);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    onFocusSectionHandled?.();
  }, [focusSectionId, onFocusSectionHandled]);

  function groupTopLevel(top: ClientProjectTask[], secs: ClientProjectSection[]) {
    const groups: Record<string, string[]> = { [NO_SECTION_KEY]: [] };
    for (const s of secs) groups[s.id] = [];
    for (const t of [...top].sort((a, b) => a.position - b.position)) {
      const key = t.section_id && groups[t.section_id] ? t.section_id : NO_SECTION_KEY;
      groups[key].push(t.id);
    }
    return groups;
  }

  // KeyboardSensor : faille d'accessibilité corrigée, cf. audit (cf. board CRM Affaires).
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function findColumn(taskId: string) {
    return Object.keys(columns).find((key) => columns[key].includes(taskId));
  }

  function handleTaskDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overRaw = String(over.id).replace(/^column:/, "");
    const activeContainer = findColumn(activeId);
    const overContainer = columns[overRaw] ? overRaw : findColumn(overRaw);
    if (!activeContainer || !overContainer || activeContainer === overContainer) return;

    setColumns((prev) => {
      const activeItems = prev[activeContainer];
      const overItems = prev[overContainer];
      const overIndex = overItems.indexOf(overRaw);
      const newActiveItems = activeItems.filter((id) => id !== activeId);
      const insertAt = overIndex >= 0 ? overIndex : overItems.length;
      const newOverItems = [...overItems.slice(0, insertAt), activeId, ...overItems.slice(insertAt)];
      return { ...prev, [activeContainer]: newActiveItems, [overContainer]: newOverItems };
    });
  }

  function handleTaskDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overRaw = String(over.id).replace(/^column:/, "");
    const container = columns[overRaw] ? overRaw : findColumn(overRaw);
    if (!container) return;

    let items = columns[container];
    const oldIndex = items.indexOf(activeId);
    const newIndex = columns[overRaw] ? items.length - 1 : items.indexOf(overRaw);
    if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
      items = arrayMove(items, oldIndex, newIndex);
      setColumns((prev) => ({ ...prev, [container]: items }));
    }

    const updates = items.map((id, index) => ({
      id,
      sectionId: container === NO_SECTION_KEY ? null : container,
      position: index,
    }));

    reorderTasks(projectId, updates).then((result) => {
      if (result?.error) {
        toast.error(result.error);
        setColumns(groupTopLevel(topLevelTasks, sections));
      }
    });
  }

  function handleSectionDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeId = String(active.id).replace(/^section:/, "");
    const overId = String(over.id).replace(/^section:/, "");
    const oldIndex = sectionOrder.indexOf(activeId);
    const newIndex = sectionOrder.indexOf(overId);
    if (oldIndex === -1 || newIndex === -1) return;
    const newOrder = arrayMove(sectionOrder, oldIndex, newIndex);
    setSectionOrder(newOrder);
    reorderSections(projectId, newOrder).then((result) => {
      if (result?.error) {
        toast.error(result.error);
        setSectionOrder(sections.map((s) => s.id));
      }
    });
  }

  const isEmpty = sections.length === 0 && tasks.length === 0;
  const sectionsById = new Map(sections.map((s) => [s.id, s]));
  const noSectionTasks = columns[NO_SECTION_KEY] ?? [];

  return (
    <TaskCustomFieldsListProvider customFields={customFields} customValues={customValues} profiles={profiles}>
    <TaskListDisplayProvider>
    <div className="space-y-6">
      <div className="flex justify-end gap-2">
        <TaskListDisplayMenu />
        <CreateCustomFieldDialog projectId={projectId} />
        <CreateSectionDialog projectId={projectId} />
        <CreateClientTaskDialog projectId={projectId} profiles={profiles} />
      </div>

      {isEmpty ? (
        <EmptyState
          icon={ListTodo}
          title="Aucune section ni tâche"
          description="Crée une première section pour organiser le travail de ce projet."
        />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleSectionDragEnd}>
          <SortableContext items={sectionOrder.map((id) => `section:${id}`)} strategy={verticalListSortingStrategy}>
            {/* Un seul DndContext pour toutes les colonnes de tâches, afin que le
                glisser-déposer fonctionne entre sections — pas un par section. */}
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragOver={handleTaskDragOver} onDragEnd={handleTaskDragEnd}>
              <div className="space-y-5">
                {sectionOrder.map((sectionId, index) => {
                  const section = sectionsById.get(sectionId);
                  if (!section) return null;
                  const taskIds = columns[sectionId] ?? [];
                  const color = sectionColor(index);
                  const blockedCount = taskIds.filter((id) => tasksById.get(id)?.status === "blocked").length;
                  return (
                    <section
                      key={sectionId}
                      ref={(el) => {
                        if (el) sectionRefs.current.set(sectionId, el);
                        else sectionRefs.current.delete(sectionId);
                      }}
                      className={`space-y-3 rounded-xl border p-3 ${color.container}`}
                    >
                      <SortableSectionHeader
                        section={section}
                        count={taskIds.length}
                        blockedCount={blockedCount}
                        projectId={projectId}
                        profiles={profiles}
                        headerClassName={color.header}
                      />
                      <TaskColumn
                        columnKey={sectionId}
                        taskIds={taskIds}
                        tasksById={tasksById}
                        childrenByParent={childrenByParent}
                        profiles={profiles}
                        projectId={projectId}
                        onOpenTask={onOpenTask}
                        emptyLabel="Aucune tâche dans cette section."
                        sections={sections}
                        allTasks={tasks}
                        blockersByTaskId={blockersByTaskId}
                        membersByTaskId={membersByTaskId}
                      />
                    </section>
                  );
                })}

                {noSectionTasks.length > 0 && (
                  <section className="space-y-2">
                    <h2 className="text-sm font-medium text-foreground">Sans section</h2>
                    <TaskColumn
                      columnKey={NO_SECTION_KEY}
                      taskIds={noSectionTasks}
                      tasksById={tasksById}
                      childrenByParent={childrenByParent}
                      profiles={profiles}
                      projectId={projectId}
                      onOpenTask={onOpenTask}
                      emptyLabel=""
                      sections={sections}
                      allTasks={tasks}
                      blockersByTaskId={blockersByTaskId}
                      membersByTaskId={membersByTaskId}
                    />
                  </section>
                )}
              </div>
            </DndContext>
          </SortableContext>
        </DndContext>
      )}
    </div>
    </TaskListDisplayProvider>
    </TaskCustomFieldsListProvider>
  );
}
