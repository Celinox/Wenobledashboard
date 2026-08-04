import type { SupabaseClient } from "@supabase/supabase-js";
import type { EntityType } from "./types";

export async function logActivity(
  supabase: SupabaseClient,
  params: {
    entityType: EntityType;
    entityId: string;
    actorId: string | null;
    type: string;
    payload?: Record<string, unknown>;
  }
) {
  await supabase.from("activities").insert({
    entity_type: params.entityType,
    entity_id: params.entityId,
    actor_id: params.actorId,
    type: params.type,
    payload: params.payload ?? {},
  });
}
