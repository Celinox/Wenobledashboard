"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ClientProjectCustomField, ClientProjectTaskCustomValue } from "@/lib/client-projects/types";
import { setCustomFieldValue } from "@/lib/client-projects/actions";
import type { ProfileRow } from "@/lib/crm/queries";

function currentValue(field: ClientProjectCustomField, value: ClientProjectTaskCustomValue | undefined): string {
  if (!value) return "";
  switch (field.field_type) {
    case "number":
    case "amount":
    case "percent":
      return value.value_number != null ? String(value.value_number) : "";
    case "date":
      return value.value_date ?? "";
    case "checkbox":
      return value.value_boolean ? "true" : "false";
    default:
      return value.value_text ?? "";
  }
}

export function TaskCustomFieldsPanel({
  taskId,
  projectId,
  fields,
  values,
  profiles,
  onChanged,
}: {
  taskId: string;
  projectId: string;
  fields: ClientProjectCustomField[];
  values: ClientProjectTaskCustomValue[];
  profiles: ProfileRow[];
  onChanged: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const valueByFieldId = new Map(values.map((v) => [v.custom_field_id, v]));

  if (fields.length === 0) return null;

  function handleChange(field: ClientProjectCustomField, value: string) {
    const fd = new FormData();
    fd.set("taskId", taskId);
    fd.set("projectId", projectId);
    fd.set("customFieldId", field.id);
    fd.set("fieldType", field.field_type);
    fd.set("value", value);
    startTransition(async () => {
      const result = await setCustomFieldValue(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      onChanged();
    });
  }

  return (
    <div className="space-y-3">
      <Label>Champs personnalisés</Label>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((field) => {
          const value = currentValue(field, valueByFieldId.get(field.id));
          return (
            <div key={field.id} className="space-y-1.5">
              <Label htmlFor={`custom-${field.id}`}>
                {field.name}
                {field.is_required && <span className="text-destructive"> *</span>}
              </Label>
              {field.field_type === "long_text" ? (
                <Textarea
                  id={`custom-${field.id}`}
                  defaultValue={value}
                  rows={2}
                  disabled={isPending}
                  onBlur={(e) => handleChange(field, e.target.value)}
                />
              ) : field.field_type === "checkbox" ? (
                <Select value={value || "false"} onValueChange={(v) => v && handleChange(field, v)} disabled={isPending}>
                  <SelectTrigger id={`custom-${field.id}`} className="w-full">
                    <SelectValue placeholder="Non">{(v: string | null) => (v === "true" ? "Oui" : "Non")}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Oui</SelectItem>
                    <SelectItem value="false">Non</SelectItem>
                  </SelectContent>
                </Select>
              ) : field.field_type === "user" ? (
                // Sélecteur de membre réel — stocke l'id du profil (identifiant
                // stable), jamais un nom libre (§16 du brief de solidification).
                <Select value={value || "none"} onValueChange={(v) => v && handleChange(field, v === "none" ? "" : v)} disabled={isPending}>
                  <SelectTrigger id={`custom-${field.id}`} className="w-full">
                    <SelectValue placeholder="Non assigné">
                      {(v: string | null) => {
                        if (!v || v === "none") return "Non assigné";
                        const p = profiles.find((pr) => pr.id === v);
                        return p ? p.full_name || p.email : "Non assigné";
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Non assigné</SelectItem>
                    {profiles.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.full_name || p.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : field.field_type === "select" ? (
                <Select value={value} onValueChange={(v) => v && handleChange(field, v)} disabled={isPending}>
                  <SelectTrigger id={`custom-${field.id}`} className="w-full">
                    <SelectValue placeholder="Choisir">{(v: string | null) => v || "Choisir"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {field.options.map((opt) => (
                      <SelectItem key={opt} value={opt}>
                        {opt}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id={`custom-${field.id}`}
                  type={field.field_type === "date" ? "date" : field.field_type === "number" || field.field_type === "amount" || field.field_type === "percent" ? "number" : "text"}
                  defaultValue={value}
                  disabled={isPending}
                  onBlur={(e) => handleChange(field, e.target.value)}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
