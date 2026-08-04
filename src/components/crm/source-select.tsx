"use client";

import { useEffect, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { getSources, type Source } from "@/lib/crm/sources-queries";
import { getActiveWorkspaceId } from "@/lib/workspace/actions";

// Les sources sont désormais gérées (voir « Gérer les sources »), plus question
// de saisie totalement libre par défaut : on ne propose que les sources actives.
export function SourceSelect({
  name,
  defaultValue,
}: {
  name: string;
  defaultValue?: string | null;
}) {
  const [sources, setSources] = useState<Source[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>();

  useEffect(() => {
    const supabase = createClient();
    getActiveWorkspaceId().then((workspaceId) =>
      getSources(supabase, workspaceId, { includeArchived: false }).then((active) => {
        setSources(active);
        if (defaultValue) {
          const match = active.find((s) => s.name === defaultValue);
          if (match) setSelectedId(match.id);
        }
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedSource = sources.find((s) => s.id === selectedId);
  // Une affaire existante peut porter une source archivée : on la conserve telle
  // quelle tant que l'utilisateur ne choisit pas explicitement autre chose.
  const submittedValue = selectedSource?.name ?? defaultValue ?? "";
  const submittedId = selectedSource?.id ?? "";

  return (
    <div className="space-y-1.5">
      <input type="hidden" name={name} value={submittedValue} />
      <input type="hidden" name={`${name}Id`} value={submittedId} />
      <Select value={selectedId} onValueChange={(v) => setSelectedId(v ?? undefined)}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Choisir une source">
            {(value: string | null) =>
              sources.find((s) => s.id === value)?.name ??
              (defaultValue && !value ? `${defaultValue} (archivée)` : "Choisir une source")
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {sources.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
