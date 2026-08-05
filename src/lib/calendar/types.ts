export type CalendarType = "personal" | "shared";
export type CalendarDefaultVisibility = "private" | "busy_only" | "detailed";
export type CalendarPermission = "view_availability" | "view_details" | "create" | "edit_own" | "edit_all" | "manage";
export type EventVisibility = "default" | "private";
export type AttendeeStatus = "pending" | "accepted" | "declined" | "tentative";
export type AttendeeRole = "organizer" | "required" | "optional";
export type CalendarColor = "blue" | "green" | "purple" | "orange" | "yellow" | "red" | "pink" | "gray" | "turquoise";
export type EventKind = "event" | "absence" | "task";
export type AbsenceType = "conge" | "absence" | "deplacement" | "indisponibilite" | "teletravail" | "autre";

export const COLOR_LABELS: Record<CalendarColor, string> = {
  blue: "Bleu",
  green: "Vert",
  purple: "Violet",
  orange: "Orange",
  yellow: "Jaune",
  red: "Rouge",
  pink: "Rose",
  gray: "Gris",
  turquoise: "Turquoise",
};

export const COLOR_CLASSES: Record<CalendarColor, { bg: string; border: string; text: string; dot: string }> = {
  blue: { bg: "bg-blue-500/10", border: "border-blue-500/40", text: "text-blue-600 dark:text-blue-400", dot: "bg-blue-500" },
  green: { bg: "bg-green-500/10", border: "border-green-500/40", text: "text-green-600 dark:text-green-400", dot: "bg-green-500" },
  purple: { bg: "bg-purple-500/10", border: "border-purple-500/40", text: "text-purple-600 dark:text-purple-400", dot: "bg-purple-500" },
  orange: { bg: "bg-accent-orange/10", border: "border-accent-orange/40", text: "text-accent-orange", dot: "bg-accent-orange" },
  yellow: { bg: "bg-yellow-500/10", border: "border-yellow-500/40", text: "text-yellow-600 dark:text-yellow-400", dot: "bg-yellow-500" },
  red: { bg: "bg-red-500/10", border: "border-red-500/40", text: "text-red-600 dark:text-red-400", dot: "bg-red-500" },
  pink: { bg: "bg-pink-500/10", border: "border-pink-500/40", text: "text-pink-600 dark:text-pink-400", dot: "bg-pink-500" },
  gray: { bg: "bg-muted", border: "border-muted-foreground/30", text: "text-muted-foreground", dot: "bg-muted-foreground" },
  turquoise: { bg: "bg-teal-500/10", border: "border-teal-500/40", text: "text-teal-600 dark:text-teal-400", dot: "bg-teal-500" },
};

export const ABSENCE_TYPE_LABELS: Record<AbsenceType, string> = {
  conge: "Congé",
  absence: "Absence",
  deplacement: "Déplacement",
  indisponibilite: "Indisponibilité",
  teletravail: "Télétravail",
  autre: "Autre",
};

export type WorkingHoursConfiguration = { days: number[]; start: string; end: string };

export type CalendarUserPreferences = {
  id: string;
  workspace_id: string;
  user_id: string;
  default_view: string;
  time_grid_step_minutes: number;
  visual_density: "compact" | "standard" | "detailed";
  visible_calendar_ids: string[];
  pinned_user_ids: string[];
  working_hours_configuration: WorkingHoursConfiguration;
  timezone: string;
};

export const CALENDAR_PERMISSION_LABELS: Record<CalendarPermission, string> = {
  view_availability: "Voir uniquement les disponibilités",
  view_details: "Voir les détails",
  create: "Créer des événements",
  edit_own: "Modifier ses événements",
  edit_all: "Modifier tous les événements",
  manage: "Gérer le calendrier",
};

export const ATTENDEE_STATUS_LABELS: Record<AttendeeStatus, string> = {
  pending: "En attente",
  accepted: "Accepté",
  declined: "Refusé",
  tentative: "Peut-être",
};

export type ProfileRef = { id: string; full_name: string | null; email: string | null; avatar_url: string | null };

export type Calendar = {
  id: string;
  workspace_id: string;
  owner_user_id: string | null;
  name: string;
  description: string | null;
  calendar_type: CalendarType;
  default_visibility: CalendarDefaultVisibility;
  default_color: CalendarColor;
  configuration: Record<string, unknown>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  owner?: ProfileRef | null;
};

export type CalendarEvent = {
  id: string;
  workspace_id: string;
  calendar_id: string;
  organizer_user_id: string | null;
  title: string;
  description: string | null;
  location: string | null;
  meeting_url: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  timezone: string;
  visibility: EventVisibility;
  color: CalendarColor | null;
  event_kind: EventKind;
  absence_type: AbsenceType | null;
  recurrence_rule: string | null;
  recurrence_until: string | null;
  recurrence_exceptions: string[];
  recurrence_parent_id: string | null;
  occurrence_date: string | null;
  linked_entity_type: string | null;
  linked_entity_id: string | null;
  created_at: string;
  updated_at: string;
  cancelled_at: string | null;
  organizer?: ProfileRef | null;
  calendar?: { id: string; name: string; calendar_type: CalendarType } | null;
  attendees?: CalendarEventAttendee[];
};

export type CalendarEventAttendee = {
  id: string;
  workspace_id: string;
  event_id: string;
  user_id: string | null;
  external_email: string | null;
  attendee_status: AttendeeStatus;
  attendee_role: AttendeeRole;
  responded_at: string | null;
  created_at: string;
  user?: ProfileRef | null;
};

/** Occurrence matérialisée d'un événement (simple ou issue d'une récurrence) pour l'affichage calendrier. */
export type EventOccurrence = {
  event: CalendarEvent;
  occurrenceStart: string;
  occurrenceEnd: string;
  isRecurring: boolean;
};

export function parseRecurrenceRule(rule: string): { freq: "DAILY" | "WEEKLY" | "MONTHLY" | "WEEKDAYS"; byDay?: number[] } | null {
  const freqMatch = /FREQ=([A-Z]+)/.exec(rule);
  if (!freqMatch) return null;
  const freq = freqMatch[1] as "DAILY" | "WEEKLY" | "MONTHLY" | "WEEKDAYS";
  const byDayMatch = /BYDAY=([A-Z,]+)/.exec(rule);
  const dayMap: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  const byDay = byDayMatch ? byDayMatch[1].split(",").map((d) => dayMap[d]) : undefined;
  return { freq, byDay };
}
