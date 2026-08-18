"use client";

import { createContext, useContext, useMemo } from "react";
import type { ClientProjectCustomField, ClientProjectTaskCustomValue, CustomFieldType } from "@/lib/client-projects/types";
import type { ProfileRow } from "@/lib/crm/queries";

export type VisibleCustomFieldValue = { field: ClientProjectCustomField; display: string };

type Ctx = {
  getVisibleValues: (taskId: string) => VisibleCustomFieldValue[];
};

const TaskCustomFieldsListContext = createContext<Ctx | null>(null);

function displayValue(type: CustomFieldType, value: ClientProjectTaskCustomValue, profiles: ProfileRow[]): string | null {
  switch (type) {
    case "user": {
      if (!value.value_text) return null;
      const profile = profiles.find((p) => p.id === value.value_text);
      return profile ? profile.full_name || profile.email : null;
    }
    case "text":
    case "long_text":
    case "select":
      return value.value_text ?? null;
    case "number":
    case "amount":
    case "percent":
      return value.value_number != null ? String(value.value_number) : null;
    case "date":
      return value.value_date ? new Date(value.value_date).toLocaleDateString("fr-FR") : null;
    case "checkbox":
      return value.value_boolean == null ? null : value.value_boolean ? "Oui" : "Non";
    default:
      return null;
  }
}

// Colonnes personnalisées marquées "afficher dans la liste" (`show_in_list`)
// — respectées ici plutôt qu'ignorées (audit de solidification, §15).
// Contexte plutôt que props forées à travers TaskColumn/SortableTaskRow/TaskNode.
export function TaskCustomFieldsListProvider({
  customFields,
  customValues,
  profiles,
  children,
}: {
  customFields: ClientProjectCustomField[];
  customValues: ClientProjectTaskCustomValue[];
  profiles: ProfileRow[];
  children: React.ReactNode;
}) {
  const value = useMemo<Ctx>(() => {
    const visibleFields = customFields.filter((f) => f.show_in_list);
    const valuesByTask = new Map<string, ClientProjectTaskCustomValue[]>();
    for (const v of customValues) {
      if (!v.task_id) continue;
      const list = valuesByTask.get(v.task_id) ?? [];
      list.push(v);
      valuesByTask.set(v.task_id, list);
    }
    return {
      getVisibleValues: (taskId: string) => {
        if (visibleFields.length === 0) return [];
        const taskValues = valuesByTask.get(taskId) ?? [];
        const out: VisibleCustomFieldValue[] = [];
        for (const field of visibleFields) {
          const v = taskValues.find((tv) => tv.custom_field_id === field.id);
          if (!v) continue;
          const display = displayValue(field.field_type, v, profiles);
          if (display) out.push({ field, display });
        }
        return out;
      },
    };
  }, [customFields, customValues, profiles]);

  return <TaskCustomFieldsListContext.Provider value={value}>{children}</TaskCustomFieldsListContext.Provider>;
}

export function useTaskCustomFieldsList(taskId: string): VisibleCustomFieldValue[] {
  const ctx = useContext(TaskCustomFieldsListContext);
  if (!ctx) return [];
  return ctx.getVisibleValues(taskId);
}
