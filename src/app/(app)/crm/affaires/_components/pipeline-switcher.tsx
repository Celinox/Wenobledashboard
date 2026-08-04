"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createPipeline, renamePipeline } from "../actions";

type Pipeline = { id: string; name: string };

export function PipelineSwitcher({
  pipelines,
  activePipelineId,
}: {
  pipelines: Pipeline[];
  activePipelineId: string | null;
}) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const activePipeline = pipelines.find((p) => p.id === activePipelineId);

  function handleSelect(id: string | null) {
    if (id) router.push(`/crm/affaires?pipeline=${id}`);
  }

  function handleCreate(formData: FormData) {
    startTransition(async () => {
      const result = await createPipeline(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Pipeline créé");
      setCreateOpen(false);
      if (result?.pipelineId) {
        router.push(`/crm/affaires?pipeline=${result.pipelineId}`);
      }
    });
  }

  function handleRename(formData: FormData) {
    startTransition(async () => {
      const result = await renamePipeline(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Pipeline renommé");
      router.refresh();
      setRenameOpen(false);
    });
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

      {activePipeline && (
        <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
          <DialogTrigger
            render={
              <Button variant="ghost" size="icon" aria-label="Renommer le pipeline">
                <Pencil className="size-4" />
              </Button>
            }
          />
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Renommer le pipeline</DialogTitle>
            </DialogHeader>
            <form action={handleRename} className="space-y-4">
              <input type="hidden" name="id" value={activePipeline.id} />
              <div className="space-y-1.5">
                <Label htmlFor="rename-pipeline">Nom</Label>
                <Input
                  id="rename-pipeline"
                  name="name"
                  defaultValue={activePipeline.name}
                  required
                />
              </div>
              <DialogFooter>
                <Button type="submit" disabled={isPending}>
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogTrigger
          render={
            <Button variant="outline" size="sm">
              <Plus className="size-4" />
              Nouveau pipeline
            </Button>
          }
        />
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouveau pipeline</DialogTitle>
          </DialogHeader>
          <form action={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-pipeline">Nom</Label>
              <Input id="new-pipeline" name="name" placeholder="Ex. Ventes B2B" required />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={isPending}>
                Créer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
