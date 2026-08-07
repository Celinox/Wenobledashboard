"use client";

import { useRouter } from "next/navigation";
import { Settings } from "lucide-react";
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

  function handleSelect(id: string | null) {
    if (id) router.push(`/crm/affaires?pipeline=${id}`);
  }

  return (
    <div className="flex items-center gap-2">
      {pipelines.length > 0 && (
        <Select value={activePipelineId ?? undefined} onValueChange={handleSelect}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Choisir un pipeline">
              {(value: string | null) =>
                pipelines.find((p) => p.id === value)?.name ?? "Choisir un pipeline"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {pipelines.map((pipeline) => (
              <SelectItem key={pipeline.id} value={pipeline.id}>
                {pipeline.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
