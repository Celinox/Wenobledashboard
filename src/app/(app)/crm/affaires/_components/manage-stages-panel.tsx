"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2, Plus, Archive, ArchiveRestore, Loader2 } from "lucide-react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { SortableRow } from "@/components/crm/sortable-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { createStage, renameStage } from "../actions";
import {
  getStagesOverview,
  reorderStages,
  updateStageType,
  updateStageColor,
  archiveStage,
  deleteStageWithReassignment,
  type StageType,
} from "@/lib/crm/pipeline-admin";

type StageRow = {
  id: string;
  name: string;
  position: number;
  isLocked: boolean;
  isArchived: boolean;
  stageType: StageType;
  color: string | null;
  dealCount: number;
};

const STAGE_TYPE_LABELS: Record<StageType, string> = {
  normal: "Normale",
  sales_entry: "Entrée Vente",
  lost: "Perdue",
};

const STAGE_COLORS = ["#5100FF", "#FF8800", "#0EA5E9", "#22C55E", "#EF4444", "#64748B"];

export function ManageStagesPanel({ pipelineId }: { pipelineId: string }) {
  const [stages, setStages] = useState<StageRow[] | null>(null);
  const [isPending, startTransition] = useTransition();
  const [deleteTarget, setDeleteTarget] = useState<StageRow | null>(null);
  const [reassignTo, setReassignTo] = useState<string>("");

  async function load() {
    const result = await getStagesOverview(pipelineId);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    setStages(result.stages);
  }

  useEffect(() => {
    setStages(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pipelineId]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!stages || !over || active.id === over.id) return;
    const oldIndex = stages.findIndex((s) => s.id === active.id);
    const newIndex = stages.findIndex((s) => s.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(stages, oldIndex, newIndex);
    setStages(reordered);
    startTransition(async () => {
      const result = await reorderStages(pipelineId, reordered.map((s) => s.id));
      if (result?.error) {
        toast.error(result.error);
        void load();
      }
    });
  }

  function handleRename(stageId: string, name: string) {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", stageId);
      fd.set("name", name);
      const result = await renameStage(fd);
      if (result?.error) toast.error(result.error);
    });
  }

  function handleTypeChange(stageId: string, stageType: StageType) {
    startTransition(async () => {
      const result = await updateStageType(stageId, stageType);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      void load();
    });
  }

  function handleColorChange(stageId: string, color: string | null) {
    startTransition(async () => {
      const result = await updateStageColor(stageId, color);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      void load();
    });
  }

  function handleArchiveToggle(stage: StageRow) {
    startTransition(async () => {
      const result = await archiveStage(stage.id, !stage.isArchived);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      void load();
    });
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    startTransition(async () => {
      const result = await deleteStageWithReassignment(
        deleteTarget.id,
        deleteTarget.dealCount > 0 ? reassignTo || null : null
      );
      if (result?.error === "target_required") {
        toast.error("Choisis une étape de destination pour les affaires.");
        return;
      }
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Étape supprimée");
      setDeleteTarget(null);
      setReassignTo("");
      void load();
    });
  }

  function handleCreate(formData: FormData) {
    startTransition(async () => {
      const result = await createStage(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      void load();
    });
  }

  if (!stages) {
    return (
      <div className="flex items-center justify-center py-10 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={stages.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">
            {stages.map((stage) => (
              <SortableRow
                key={stage.id}
                id={stage.id}
                disabled={stage.isLocked || isPending}
                className={`rounded-md border border-border px-2 py-1.5 ${stage.isArchived ? "opacity-50" : ""}`}
              >
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <button
                        type="button"
                        className="size-4 shrink-0 rounded-full border border-border"
                        style={{ backgroundColor: stage.color ?? "transparent" }}
                        aria-label="Changer la couleur"
                      />
                    }
                  />
                  <DropdownMenuContent align="start" className="flex w-auto gap-1 p-1.5">
                    {STAGE_COLORS.map((color) => (
                      <DropdownMenuItem
                        key={color}
                        className="size-6 shrink-0 rounded-full border border-border p-0"
                        style={{ backgroundColor: color }}
                        onClick={() => handleColorChange(stage.id, color)}
                      />
                    ))}
                    <DropdownMenuItem
                      className="flex size-6 shrink-0 items-center justify-center rounded-full border border-dashed border-border p-0 text-[10px] text-muted-foreground"
                      onClick={() => handleColorChange(stage.id, null)}
                    >
                      ×
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Input
                  defaultValue={stage.name}
                  disabled={stage.isLocked}
                  className="h-8 flex-1 min-w-24"
                  onBlur={(e) => {
                    const value = e.target.value.trim();
                    if (value && value !== stage.name) handleRename(stage.id, value);
                  }}
                />
                <Select
                  value={stage.stageType}
                  onValueChange={(value) => handleTypeChange(stage.id, value as StageType)}
                  disabled={stage.isLocked}
                >
                  <SelectTrigger className="h-8 w-36 shrink-0">
                    <SelectValue>{STAGE_TYPE_LABELS[stage.stageType]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(STAGE_TYPE_LABELS) as StageType[]).map((type) => (
                      <SelectItem key={type} value={type}>
                        {STAGE_TYPE_LABELS[type]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Badge variant="outline" className="shrink-0">
                  {stage.dealCount} affaire{stage.dealCount > 1 ? "s" : ""}
                </Badge>
                {!stage.isLocked && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      onClick={() => handleArchiveToggle(stage)}
                      aria-label={stage.isArchived ? "Restaurer" : "Archiver"}
                    >
                      {stage.isArchived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      onClick={() => setDeleteTarget(stage)}
                      aria-label="Supprimer"
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </>
                )}
              </SortableRow>
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <form
        action={(fd) => {
          fd.set("pipelineId", pipelineId);
          handleCreate(fd);
        }}
        className="flex items-center gap-2 border-t border-border pt-3"
      >
        <Input name="name" placeholder="Nouvelle étape" required className="h-8" />
        <Button type="submit" size="sm" variant="outline" disabled={isPending}>
          <Plus className="size-4" />
          Ajouter
        </Button>
      </form>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer l&apos;étape « {deleteTarget?.name} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget && deleteTarget.dealCount > 0
                ? `Cette étape contient ${deleteTarget.dealCount} affaire${deleteTarget.dealCount > 1 ? "s" : ""}. Choisis où les déplacer avant de supprimer l'étape.`
                : "Cette étape est vide. La suppression est définitive."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteTarget && deleteTarget.dealCount > 0 && (
            <Select value={reassignTo} onValueChange={(value) => setReassignTo(value ?? "")}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Déplacer les affaires vers…" />
              </SelectTrigger>
              <SelectContent>
                {stages
                  .filter((s) => s.id !== deleteTarget.id)
                  .map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setReassignTo("")}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              disabled={isPending || Boolean(deleteTarget && deleteTarget.dealCount > 0 && !reassignTo)}
              onClick={confirmDelete}
            >
              {deleteTarget && deleteTarget.dealCount > 0 ? "Déplacer et supprimer" : "Supprimer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
