import { EmptyState } from "@/components/crm/empty-state";
import { History } from "lucide-react";
import type { ProjectActivityEntry as ActivityRow } from "@/lib/internal-projects/queries";

const EVENT_LABELS: Record<string, string> = {
  project_created: "a créé le projet",
  dri_changed: "a changé le DRI",
  due_date_changed: "a modifié l'échéance",
  status_changed: "a changé le statut",
  task_created: "a créé la tâche",
  task_completed: "a terminé une tâche",
  task_status_changed: "a changé le statut d'une tâche",
};

export function ActivityTab({ activity }: { activity: ActivityRow[] }) {
  if (activity.length === 0) {
    return <EmptyState icon={History} title="Aucune activité" description="L'historique du projet apparaîtra ici." />;
  }

  return (
    <ul className="space-y-3">
      {activity.map((event) => (
        <li key={event.id} className="flex items-start gap-3 text-sm">
          <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent-orange" />
          <div>
            <p>
              <span className="font-medium text-foreground">
                {event.actor?.full_name || event.actor?.email || "Quelqu'un"}
              </span>{" "}
              {EVENT_LABELS[event.event_type] ?? event.event_type}
              {event.new_value && event.event_type !== "task_created" ? ` — ${event.new_value}` : ""}
              {event.event_type === "task_created" && event.new_value ? ` : ${event.new_value}` : ""}
            </p>
            <p className="text-xs text-muted-foreground">
              {new Date(event.created_at).toLocaleString("fr-FR")}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
