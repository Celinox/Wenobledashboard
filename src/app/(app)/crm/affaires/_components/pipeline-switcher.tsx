"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Settings, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ManagePipelinesDialog } from "./manage-pipelines-dialog";

type Pipeline = { id: string; name: string };

export function PipelineSwitcher({
  pipelines,
  activePipelineId,
}: {
  pipelines: Pipeline[];
  activePipelineId: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // État local pour un retour visuel immédiat au clic (le sélecteur affiche
  // le nouveau pipeline sans attendre la réponse serveur), plutôt que
  // dépendre uniquement de `activePipelineId` qui ne se met à jour qu'une
  // fois le Server Component parent re-rendu.
  const [selectedId, setSelectedId] = useState(activePipelineId);

  useEffect(() => {
    setSelectedId(activePipelineId);
  }, [activePipelineId]);

  function handleSelect(id: string | null) {
    if (!id) return;
    setSelectedId(id);
    startTransition(() => {
      router.push(`/crm/affaires?pipeline=${id}`);
    });
  }

  return (
    <div className="flex items-center gap-2">
      {pipelines.length > 0 && (
        <div className="relative">
          <Select value={selectedId ?? undefined} onValueChange={handleSelect}>
            <SelectTrigger className="w-56">
              <SelectValue placeholder="Choisir un pipeline">
                {(value: string | null) =>
                  pipelines.find((p) => p.id === value)?.name ?? "Choisir un pipeline"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {pipelines.map((pipeline) => (
                <SelectItem
                  key={pipeline.id}
                  value={pipeline.id}
                  // Préchargement RSC au survol : le payload du pipeline est
                  // déjà en cache Next.js quand l'utilisateur clique, ce qui
                  // rend le changement quasi instantané pour les pipelines
                  // qu'il a le temps de survoler avant de cliquer.
                  onMouseEnter={() => router.prefetch(`/crm/affaires?pipeline=${pipeline.id}`)}
                >
                  {pipeline.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {isPending && (
            <Loader2 className="absolute top-1/2 right-8 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
        </div>
      )}

      <ManagePipelinesDialog
        trigger={
          <Button variant="ghost" size="icon" aria-label="Gérer les pipelines">
            <Settings className="size-4" />
          </Button>
        }
      />
    </div>
  );
}
