"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MoreHorizontal } from "lucide-react";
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
import { PriorityBadge } from "@/lib/internal-projects/badges";
import { TASK_STATUS_LABELS, isOverdue, type InternalTask } from "@/lib/internal-projects/types";
import { setInternalTaskStatus, convertInternalTaskToSubtask, promoteInternalTaskOneLevel } from "@/lib/internal-projects/actions";
import { StartTaskButton } from "@/components/productivity/start-task-button";

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

function formatTrackedSeconds(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.round((totalSeconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

export function TaskRow({
  task,
  indent = false,
  productivityTaskId = null,
  trackedSeconds = 0,
  possibleParents = [],
}: {
  task: InternalTask;
  indent?: boolean;
  productivityTaskId?: string | null;
  trackedSeconds?: number;
  /** Tâches de premier niveau du même projet pouvant devenir le nouveau parent (menu accessible "Convertir en sous-tâche de…"). */
  possibleParents?: InternalTask[];
}) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const overdue = isOverdue(task.due_date, task.status);

  function handleStatusChange(status: string) {
    const formData = new FormData();
    formData.set("id", task.id);
    formData.set("status", status);
    startTransition(async () => {
      const result = await setInternalTaskStatus(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  function handleConvertToSubtask(newParentId: string) {
    const fd = new FormData();
    fd.set("taskId", task.id);
    fd.set("newParentId", newParentId);
    startTransition(async () => {
      const result = await convertInternalTaskToSubtask(fd);
      if ("error" in result) toast.error(result.error);
      else router.refresh();
    });
  }

  function handlePromote() {
    const fd = new FormData();
    fd.set("taskId", task.id);
    startTransition(async () => {
      const result = await promoteInternalTaskOneLevel(fd);
      if ("error" in result) toast.error(result.error);
      else router.refresh();
    });
  }

  const eligibleParents = possibleParents.filter((t) => t.id !== task.id);

  return (
    <div className={`flex items-center gap-3 rounded-md border border-border px-3 py-2 ${indent ? "ml-6" : ""}`}>
      <div className="flex-1 min-w-0">
        <p className="truncate text-sm font-medium text-foreground">{task.title}</p>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {task.due_date && (
            <span className={overdue ? "text-destructive" : undefined}>
              {new Date(task.due_date).toLocaleDateString("fr-FR")}
            </span>
          )}
          {task.project && !indent && <span>· {task.project.name}</span>}
          {trackedSeconds > 0 && <span>· {formatTrackedSeconds(trackedSeconds)} (Productivity)</span>}
        </div>
      </div>

      <PriorityBadge priority={task.priority} />

      {task.status !== "done" && (
        <StartTaskButton
          sourceType="internal_task"
          sourceId={task.id}
          title={task.title}
          dueDate={task.due_date}
          initialProductivityTaskId={productivityTaskId}
          compact
        />
      )}

      {task.assignee && (
        <Avatar size="sm">
          {task.assignee.avatar_url && <AvatarImage src={task.assignee.avatar_url} alt="" />}
          <AvatarFallback className="bg-accent-orange text-white text-xs">
            {initials(task.assignee.full_name || task.assignee.email || "?")}
          </AvatarFallback>
        </Avatar>
      )}

      <Select value={task.status} onValueChange={(v) => v && handleStatusChange(v)} disabled={isPending}>
        <SelectTrigger className="w-36">
          <SelectValue placeholder="Statut">
            {(value: string | null) => TASK_STATUS_LABELS[(value as keyof typeof TASK_STATUS_LABELS) ?? "todo"]}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {Object.entries(TASK_STATUS_LABELS).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {(eligibleParents.length > 0 || task.parent_task_id) && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" disabled={isPending} />}>
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {eligibleParents.length > 0 && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Convertir en sous-tâche de…</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {eligibleParents.map((t) => (
                    <DropdownMenuItem key={t.id} onClick={() => handleConvertToSubtask(t.id)}>
                      {t.title}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            {task.parent_task_id && (
              <>
                {eligibleParents.length > 0 && <DropdownMenuSeparator />}
                <DropdownMenuItem onClick={handlePromote}>Remonter d&apos;un niveau</DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
