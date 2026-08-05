import type { SupabaseClient } from "@supabase/supabase-js";
import { getMyPersonalCalendar } from "@/lib/calendar/queries";

// Productivity → Calendrier uniquement (première tranche de la synchro
// bidirectionnelle). La tâche reste la source de vérité : cette fonction ne
// fait que refléter son état dans `calendar_events`, jamais l'inverse.
// Appelée après chaque création/modification/statut/archivage de tâche.
export async function syncTaskCalendarEvent(
  supabase: SupabaseClient,
  workspaceId: string,
  task: {
    id: string;
    title: string;
    owner_user_id: string;
    status: string;
    planned_date: string | null;
    planned_time: string | null;
    estimated_minutes: number | null;
    calendar_sync_enabled: boolean;
  }
): Promise<void> {
  const { data: existing } = await supabase
    .from("calendar_events")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("linked_entity_type", "productivity_task")
    .eq("linked_entity_id", task.id)
    .is("cancelled_at", null)
    .maybeSingle();

  const shouldShow =
    task.calendar_sync_enabled && Boolean(task.planned_date) && task.status !== "cancelled" && task.status !== "done";

  if (!shouldShow) {
    // Tâche terminée : on masque sa représentation calendrier sans jamais
    // toucher à l'historique de la tâche elle-même (§7 — "ne pas supprimer
    // son historique"). Rouverte, `shouldShow` redevient vrai et le bloc
    // ci-dessous la recrée.
    if (existing) {
      await supabase.from("calendar_events").update({ cancelled_at: new Date().toISOString() }).eq("id", existing.id as string);
    }
    return;
  }

  const hasTime = Boolean(task.planned_time);
  const startsAt = new Date(`${task.planned_date}T${task.planned_time ?? "09:00:00"}`);
  const durationMin = task.estimated_minutes ?? 30;
  const endsAt = new Date(startsAt.getTime() + durationMin * 60000);

  const fields = {
    title: task.title,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    all_day: !hasTime,
    event_kind: "task" as const,
    color: "blue" as const,
    organizer_user_id: task.owner_user_id,
    linked_entity_type: "productivity_task",
    linked_entity_id: task.id,
    cancelled_at: null,
  };

  if (existing) {
    await supabase.from("calendar_events").update(fields).eq("id", existing.id as string);
    return;
  }

  const calendar = await getMyPersonalCalendar(supabase, workspaceId, task.owner_user_id);
  if (!calendar) return;

  await supabase.from("calendar_events").insert({ ...fields, workspace_id: workspaceId, calendar_id: calendar.id, timezone: "Europe/Paris" });
}
