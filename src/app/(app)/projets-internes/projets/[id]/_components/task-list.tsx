import type { InternalTask } from "@/lib/internal-projects/types";
import type { ProfileRow } from "@/lib/crm/queries";
import { EmptyState } from "@/components/crm/empty-state";
import { ListTodo } from "lucide-react";
import { TaskRow } from "./task-row";
import { CreateTaskDialog } from "./create-task-dialog";
import { getMyProductivityLinksForSources, getSourceTotalSecondsForSources } from "@/lib/productivity/links";

export async function TaskList({
  tasks,
  projectId,
  profiles,
}: {
  tasks: InternalTask[];
  projectId: string;
  profiles: ProfileRow[];
}) {
  const topLevel = tasks.filter((t) => !t.parent_task_id);
  const subtasksByParent = new Map<string, InternalTask[]>();
  for (const t of tasks) {
    if (t.parent_task_id) {
      const list = subtasksByParent.get(t.parent_task_id) ?? [];
      list.push(t);
      subtasksByParent.set(t.parent_task_id, list);
    }
  }
  const taskIds = tasks.map((t) => t.id);
  const [productivityLinks, trackedSeconds] = await Promise.all([
    getMyProductivityLinksForSources("internal_task", taskIds),
    getSourceTotalSecondsForSources("internal_task", taskIds),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <CreateTaskDialog projectId={projectId} profiles={profiles} />
      </div>

      {topLevel.length === 0 ? (
        <EmptyState icon={ListTodo} title="Aucune tâche" description="Ajoute la première tâche de ce projet." />
      ) : (
        <div className="space-y-3">
          {topLevel.map((task) => (
            <div key={task.id} className="space-y-2">
              <TaskRow
                task={task}
                productivityTaskId={productivityLinks.get(task.id) ?? null}
                trackedSeconds={trackedSeconds.get(task.id) ?? 0}
                possibleParents={topLevel}
              />
              {(subtasksByParent.get(task.id) ?? []).map((sub) => (
                <TaskRow
                  key={sub.id}
                  task={sub}
                  indent
                  productivityTaskId={productivityLinks.get(sub.id) ?? null}
                  trackedSeconds={trackedSeconds.get(sub.id) ?? 0}
                  possibleParents={topLevel}
                />
              ))}
              <div className="ml-6">
                <CreateTaskDialog
                  projectId={projectId}
                  parentTaskId={task.id}
                  profiles={profiles}
                  triggerLabel="Ajouter une sous-tâche"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
