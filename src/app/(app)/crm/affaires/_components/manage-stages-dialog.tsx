"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowUp, ArrowDown, Trash2, Settings2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { createStage, renameStage, deleteStage, moveStage } from "../actions";

type Stage = { id: string; name: string; position: number };

export function ManageStagesDialog({
  pipelineId,
  stages,
}: {
  pipelineId: string;
  stages: Stage[];
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function run(action: (formData: FormData) => Promise<{ error?: string }>, formData: FormData) {
    startTransition(async () => {
      const result = await action(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="ghost" size="sm">
            <Settings2 className="size-4" />
            Gérer les étapes
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Étapes du pipeline</DialogTitle>
        </DialogHeader>

        <div className="space-y-2">
          {stages.map((stage, index) => (
            <div
              key={stage.id}
              className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1.5"
            >
              <div className="flex flex-col">
                <button
                  type="button"
                  disabled={index === 0 || isPending}
                  onClick={() => {
                    const fd = new FormData();
                    fd.set("id", stage.id);
                    fd.set("direction", "up");
                    run(moveStage, fd);
                  }}
                  className="text-muted-foreground hover:text-foreground disabled:opacity-30"
                  aria-label="Monter"
                >
                  <ArrowUp className="size-3.5" />
                </button>
                <button
                  type="button"
                  disabled={index === stages.length - 1 || isPending}
                  onClick={() => {
                    const fd = new FormData();
                    fd.set("id", stage.id);
                    fd.set("direction", "down");
                    run(moveStage, fd);
                  }}
                  className="text-muted-foreground hover:text-foreground disabled:opacity-30"
                  aria-label="Descendre"
                >
                  <ArrowDown className="size-3.5" />
                </button>
              </div>

              <Input
                defaultValue={stage.name}
                className="h-8 flex-1"
                onBlur={(e) => {
                  if (e.target.value.trim() && e.target.value !== stage.name) {
                    const fd = new FormData();
                    fd.set("id", stage.id);
                    fd.set("name", e.target.value.trim());
                    run(renameStage, fd);
                  }
                }}
              />

              <AlertDialog>
                <AlertDialogTrigger
                  render={
                    <Button variant="ghost" size="icon" className="size-8 shrink-0">
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  }
                />
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Supprimer l&apos;étape « {stage.name} » ?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Cette action est irréversible. Si des affaires sont encore dans cette
                      étape, la suppression sera bloquée.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Annuler</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => {
                        const fd = new FormData();
                        fd.set("id", stage.id);
                        run(deleteStage, fd);
                      }}
                    >
                      Supprimer
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          ))}
        </div>

        <form
          action={(fd) => run(createStage, fd)}
          className="flex items-center gap-2 border-t border-border pt-3"
        >
          <input type="hidden" name="pipelineId" value={pipelineId} />
          <Input name="name" placeholder="Nouvelle étape" required className="h-8" />
          <Button type="submit" size="sm" variant="outline" disabled={isPending}>
            <Plus className="size-4" />
            Ajouter
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
