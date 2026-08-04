import type { SupabaseClient } from "@supabase/supabase-js";
import type { Calendar, CalendarPermission } from "./types";

export type CalendarAccess = {
  canViewAvailability: boolean;
  canViewDetails: boolean;
  canCreate: boolean;
  canEditOwn: boolean;
  canEditAll: boolean;
  canManage: boolean;
};

const NO_ACCESS: CalendarAccess = { canViewAvailability: false, canViewDetails: false, canCreate: false, canEditOwn: false, canEditAll: false, canManage: false };

/**
 * Un calendrier n'est jamais public par défaut (cf. section 24/47) : seul le
 * propriétaire a un accès complet d'office, tout le reste passe par une
 * permission explicite dans calendar_permissions.
 */
export async function getCalendarAccess(supabase: SupabaseClient, viewerId: string, calendar: Calendar): Promise<CalendarAccess> {
  if (calendar.owner_user_id === viewerId) {
    return { canViewAvailability: true, canViewDetails: true, canCreate: true, canEditOwn: true, canEditAll: true, canManage: true };
  }

  const { data } = await supabase.from("calendar_permissions").select("permission").eq("calendar_id", calendar.id).eq("user_id", viewerId);
  const perms = new Set((data ?? []).map((r) => r.permission as CalendarPermission));
  if (perms.size === 0) return NO_ACCESS;

  const manage = perms.has("manage");
  return {
    canViewAvailability: true, // toute permission accordée donne au moins la disponibilité
    canViewDetails: manage || perms.has("view_details") || perms.has("edit_own") || perms.has("edit_all"),
    canCreate: manage || perms.has("create") || perms.has("edit_all"),
    canEditOwn: manage || perms.has("edit_own") || perms.has("edit_all"),
    canEditAll: manage || perms.has("edit_all"),
    canManage: manage,
  };
}
