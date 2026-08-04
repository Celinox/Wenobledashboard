import type { DealWithRelations } from "./queries";
import type { Task } from "./types";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

// Prochaine action (tâche/relance) d'une affaire : la même définition doit être
// utilisée partout où « prochaine action » s'affiche (cartes Kanban CRM et Ventes,
// fiche détaillée, Mon travail) pour éviter toute divergence entre les vues.
export function getNextTaskForDeal(tasksForDeal: Task[]): Task | null {
  const upcoming = tasksForDeal
    .filter((t) => t.status !== "done" && t.status !== "cancelled")
    .sort((a, b) => {
      if (!a.due_date && !b.due_date) return 0;
      if (!a.due_date) return 1;
      if (!b.due_date) return -1;
      return a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : 0;
    });
  return upcoming[0] ?? null;
}

export function groupTasksByDeal(tasks: Task[]): Record<string, Task[]> {
  const groups: Record<string, Task[]> = {};
  for (const task of tasks) {
    if (!task.deal_id) continue;
    if (!groups[task.deal_id]) groups[task.deal_id] = [];
    groups[task.deal_id].push(task);
  }
  return groups;
}

export function getAttentionReason(
  deal: DealWithRelations,
  context: { tasksForDeal: Task[]; lastActivityAt: string | null }
): string | null {
  const now = Date.now();
  const { tasksForDeal, lastActivityAt } = context;

  const hasOverdueTask = tasksForDeal.some(
    (t) =>
      t.status !== "done" &&
      t.status !== "cancelled" &&
      t.due_date &&
      t.due_date < new Date().toISOString().slice(0, 10)
  );
  if (hasOverdueTask) return "Une relance est en retard";

  if (deal.estimated_close_date) {
    const closeMs = new Date(deal.estimated_close_date).getTime();
    if (closeMs - now < SEVEN_DAYS_MS && closeMs - now > -SEVEN_DAYS_MS) {
      return "Clôture estimée dans moins de 7 jours";
    }
  }

  const hasUpcomingTask = tasksForDeal.some(
    (t) =>
      t.status !== "done" &&
      t.status !== "cancelled" &&
      t.due_date &&
      t.due_date >= new Date().toISOString().slice(0, 10)
  );
  if (!hasUpcomingTask) return "Aucune prochaine action planifiée";

  const reference = lastActivityAt ?? deal.created_at;
  if (reference && now - new Date(reference).getTime() > SEVEN_DAYS_MS) {
    const days = Math.floor((now - new Date(reference).getTime()) / (24 * 60 * 60 * 1000));
    return `Aucune activité depuis ${days} jours`;
  }

  return null;
}
