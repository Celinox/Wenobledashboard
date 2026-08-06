import type { Activity } from "@/lib/crm/types";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

export function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function describeActivity(activity: Activity): string {
  const payload = activity.payload as Record<string, string | undefined>;
  switch (activity.type) {
    case "deal_created":
      return `a créé l'affaire${payload.name ? ` « ${payload.name} »` : ""}`;
    case "prospect_created":
      return `a créé le prospect${payload.name ? ` « ${payload.name} »` : ""}`;
    case "stage_changed":
      return `a déplacé l'affaire de « ${payload.from ?? "?"} » vers « ${payload.to ?? "?"} »`;
    case "owner_changed":
      return "a changé le responsable";
    case "amount_changed":
      return `a changé le montant (${payload.from ?? "—"} → ${payload.to ?? "—"})`;
    case "source_changed":
      return `a renseigné la source (${payload.from ?? "—"} → ${payload.to ?? "—"})`;
    case "deal_won":
      return "a marqué l'affaire comme gagnée";
    case "deal_lost":
      return "a marqué l'affaire comme perdue";
    case "deal_reopened":
      return "a rouvert l'affaire";
    case "crm_deal_lost":
      return "a marqué l'affaire comme perdue (CRM)";
    case "crm_deal_reopened":
      return "a rouvert l'affaire depuis l'Historique CRM";
    case "crm_deal_transferred_to_sales":
      return "a transféré l'affaire vers Vente";
    case "sales_deal_reopened":
      return "a rouvert l'affaire depuis l'Historique Vente";
    case "note_added":
      return "a ajouté une note";
    case "comment_added":
      return "a publié un commentaire";
    case "task_created":
      return `a créé la tâche « ${payload.title ?? ""} »`;
    case "task_updated":
      return `a modifié la tâche « ${payload.title ?? ""} »`;
    case "task_completed":
      return `a terminé la tâche « ${payload.title ?? ""} »`;
    case "task_cancelled":
      return `a annulé la tâche « ${payload.title ?? ""} »`;
    default:
      return activity.type;
  }
}

export function ActivityFeed({ activities }: { activities: Activity[] }) {
  if (activities.length === 0) {
    return <p className="text-sm text-muted-foreground">Aucune activité pour l'instant.</p>;
  }

  return (
    <ul className="space-y-3">
      {activities.map((activity) => {
        const actorName = activity.actor?.full_name || activity.actor?.email || "Quelqu'un";
        return (
          <li key={activity.id} className="flex items-start gap-2.5 text-sm">
            <Avatar className="mt-0.5 size-6 shrink-0">
              <AvatarFallback className="bg-surface-subtle text-[10px] text-foreground">
                {initials(actorName)}
              </AvatarFallback>
            </Avatar>
            <p className="leading-relaxed">
              <span className="font-medium">{actorName}</span>{" "}
              <span className="text-muted-foreground">{describeActivity(activity)}</span>{" "}
              <span className="text-xs text-muted-foreground">
                · {formatDateTime(activity.created_at)}
              </span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}
