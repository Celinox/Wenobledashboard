"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import type { ProfileRow } from "@/lib/crm/queries";
import type { ClientProjectBlocker, ClientProjectSection, ClientProjectTask, ClientProjectTaskMember } from "@/lib/client-projects/types";
import { TaskNode } from "./task-node";

export function SortableTaskRow({
  task,
  childrenByParent,
  profiles,
  projectId,
  onOpenTask,
  sections,
  allTasks,
  blockersByTaskId,
  membersByTaskId,
}: {
  task: ClientProjectTask;
  childrenByParent: Map<string, ClientProjectTask[]>;
  profiles: ProfileRow[];
  projectId: string;
  onOpenTask: (taskId: string) => void;
  sections: ClientProjectSection[];
  allTasks: ClientProjectTask[];
  blockersByTaskId: Map<string, ClientProjectBlocker[]>;
  membersByTaskId: Map<string, ClientProjectTaskMember[]>;
}) {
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
      <div className="min-w-0 flex-1">
        <TaskNode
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
      </div>
    </div>
  );
}
