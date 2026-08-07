"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, MoreHorizontal, ArrowLeft, Loader2, Star } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { createPipeline, renamePipeline } from "../actions";
import {
  getPipelinesOverview,
  reorderPipelines,
  duplicatePipeline,
  setDefaultPipeline,
  archivePipeline,
  restorePipeline,
  deletePipeline,
  getPipelineDeletionSummary,
} from "@/lib/crm/pipeline-admin";
import { ManageStagesPanel } from "./manage-stages-panel";

type PipelineRow = {
  id: string;
  name: string;
  position: number;
  isLocked: boolean;
  isDefault: boolean;
  isArchived: boolean;
  stageCount: number;
  activeDealCount: number;
};

type ArchiveFilter = "active" | "archived" | "all";

export function ManagePipelinesDialog({ trigger }: { trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pipelines, setPipelines] = useState<PipelineRow[] | null>(null);
  const [filter, setFilter] = useState<ArchiveFilter>("active");
  const [detailPipelineId, setDetailPipelineId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<PipelineRow | null>(null);
  const [deleteState, setDeleteState] = useState<
    | null
    | { pipeline: PipelineRow; loading: true }
    | { pipeline: PipelineRow; loading: false; activeDealCount: number; historicalDealCount: number }
  >(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  async function load() {
    const result = await getPipelinesOverview();
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    setPipelines(result.pipelines);
  }

  useEffect(() => {
    if (open) {
      setPipelines(null);
      setDetailPipelineId(null);
      void load();
    }
  }, [open]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const visible = (pipelines ?? []).filter((p) => {
    if (p.isLocked) return false; // le Pipeline Vente a sa propre gestion (verrouillé, non listé ici)
    if (filter === "active") return !p.isArchived;
    if (filter === "archived") return p.isArchived;
    return true;
  });

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!pipelines || !over || active.id === over.id) return;
    const oldIndex = visible.findIndex((p) => p.id === active.id);
    const newIndex = visible.findIndex((p) => p.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reorderedVisible = arrayMove(visible, oldIndex, newIndex);
    const otherIds = new Set(reorderedVisible.map((p) => p.id));
    const merged = [...reorderedVisible, ...pipelines.filter((p) => !otherIds.has(p.id))];
    setPipelines(merged);
    startTransition(async () => {
      const result = await reorderPipelines(reorderedVisible.map((p) => p.id));
      if (result?.error) {
        toast.error(result.error);
        void load();
      } else {
        router.refresh();
      }
    });
  }

  function runAction(promise: Promise<{ error?: string }>, successMessage?: string) {
    startTransition(async () => {
      const result = await promise;
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      if (successMessage) toast.success(successMessage);
      router.refresh();
      void load();
    });
  }

  async function openDeleteDialog(pipeline: PipelineRow) {
    setDeleteState({ pipeline, loading: true });
    const summary = await getPipelineDeletionSummary(pipeline.id);
    if ("error" in summary) {
      toast.error(summary.error);
      setDeleteState(null);
      return;
    }
    setDeleteState({
      pipeline,
      loading: false,
      activeDealCount: summary.activeDealCount,
      historicalDealCount: summary.historicalDealCount,
    });
  }

  function confirmDelete() {
    if (!deleteState || deleteState.loading) return;
    startTransition(async () => {
      const result = await deletePipeline(deleteState.pipeline.id);
      if (result?.error === "not_deletable") {
        toast.error("Ce pipeline contient des affaires : archive-le ou déplace les affaires d'abord.");
        return;
      }
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Pipeline supprimé");
      setDeleteState(null);
      router.refresh();
      void load();
    });
  }

  function handleCreate() {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("name", "Nouveau pipeline");
      const result = await createPipeline(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Pipeline créé");
      router.refresh();
      void load();
      if (result?.pipelineId) setDetailPipelineId(result.pipelineId);
    });
  }

  const detailPipeline = pipelines?.find((p) => p.id === detailPipelineId) ?? null;

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <span onClick={() => setOpen(true)}>{trigger}</span>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {detailPipeline ? (
                <span className="flex items-center gap-2">
                  <Button variant="ghost" size="icon-sm" onClick={() => setDetailPipelineId(null)} aria-label="Retour">
                    <ArrowLeft className="size-4" />
                  </Button>
                  Étapes — {detailPipeline.name}
                </span>
              ) : (
                "Gérer les pipelines"
              )}
            </DialogTitle>
          </DialogHeader>

          {detailPipeline ? (
            <ManageStagesPanel pipelineId={detailPipeline.id} />
          ) : !pipelines ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Select value={filter} onValueChange={(v) => setFilter(v as ArchiveFilter)}>
                  <SelectTrigger className="h-8 w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Actifs</SelectItem>
                    <SelectItem value="archived">Archivés</SelectItem>
                    <SelectItem value="all">Tous</SelectItem>
                  </SelectContent>
                </Select>
                <Button size="sm" onClick={handleCreate} disabled={isPending}>
                  <Plus className="size-4" />
                  Nouveau pipeline
                </Button>
              </div>

              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={visible.map((p) => p.id)} strategy={verticalListSortingStrategy}>
                  <div className="space-y-2">
                    {visible.length === 0 && (
                      <p className="py-6 text-center text-sm text-muted-foreground">Aucun pipeline dans ce filtre.</p>
                    )}
                    {visible.map((pipeline) => (
                      <SortableRow
                        key={pipeline.id}
                        id={pipeline.id}
                        disabled={filter !== "active" || isPending}
                        className={`rounded-md border border-border px-3 py-2 ${pipeline.isArchived ? "opacity-60" : ""}`}
                      >
                        <div className="flex flex-1 items-center gap-2 min-w-0">
                          <span className="truncate font-medium">{pipeline.name}</span>
                          {pipeline.isDefault && (
                            <Badge variant="secondary" className="shrink-0 gap-1">
                              <Star className="size-3" />
                              Par défaut
                            </Badge>
                          )}
                          {pipeline.isArchived && (
                            <Badge variant="outline" className="shrink-0">
                              Archivé
                            </Badge>
                          )}
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {pipeline.activeDealCount} affaire{pipeline.activeDealCount !== 1 ? "s" : ""} · {pipeline.stageCount} étape
                          {pipeline.stageCount !== 1 ? "s" : ""}
                        </span>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button variant="ghost" size="icon" className="size-8 shrink-0">
                                <MoreHorizontal className="size-4" />
                              </Button>
                            }
                          />
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setDetailPipelineId(pipeline.id)}>Ouvrir</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setRenameTarget(pipeline)}>Renommer</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => runAction(duplicatePipeline(pipeline.id), "Pipeline dupliqué")}>
                              Dupliquer
                            </DropdownMenuItem>
                            {!pipeline.isDefault && !pipeline.isArchived && (
                              <DropdownMenuItem onClick={() => runAction(setDefaultPipeline(pipeline.id), "Pipeline par défaut mis à jour")}>
                                Définir par défaut
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator />
                            {pipeline.isArchived ? (
                              <DropdownMenuItem onClick={() => runAction(restorePipeline(pipeline.id), "Pipeline restauré")}>
                                Restaurer
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem onClick={() => runAction(archivePipeline(pipeline.id), "Pipeline archivé")}>
                                Archiver
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => void openDeleteDialog(pipeline)}
                            >
                              Supprimer
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </SortableRow>
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renameTarget)} onOpenChange={(next) => !next && setRenameTarget(null)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Renommer le pipeline</DialogTitle>
          </DialogHeader>
          <form
            action={(fd) => {
              startTransition(async () => {
                const result = await renamePipeline(fd);
                if (result?.error) {
                  toast.error(result.error);
                  return;
                }
                setRenameTarget(null);
                router.refresh();
                void load();
              });
            }}
            className="space-y-4"
          >
            <input type="hidden" name="id" value={renameTarget?.id ?? ""} />
            <div className="space-y-1.5">
              <Label htmlFor="rename-pipeline-2">Nom</Label>
              <Input id="rename-pipeline-2" name="name" defaultValue={renameTarget?.name} required />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={isPending}>
                Enregistrer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteState)} onOpenChange={(next) => !next && setDeleteState(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer « {deleteState?.pipeline.name} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteState?.loading ? (
                "Analyse en cours…"
              ) : deleteState && (deleteState.activeDealCount > 0 || deleteState.historicalDealCount > 0) ? (
                <>
                  {deleteState.activeDealCount} affaire{deleteState.activeDealCount !== 1 ? "s" : ""} active
                  {deleteState.activeDealCount !== 1 ? "s" : ""}, {deleteState.historicalDealCount} affaire
                  {deleteState.historicalDealCount !== 1 ? "s" : ""} historique{deleteState.historicalDealCount !== 1 ? "s" : ""}.
                  Ce pipeline ne peut pas être supprimé directement — utilise « Archiver » à la place, ou déplace les affaires
                  vers un autre pipeline avant de réessayer.
                </>
              ) : (
                "Ce pipeline est vide et n'a jamais été utilisé. La suppression est définitive."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            {!deleteState?.loading && deleteState && deleteState.activeDealCount === 0 && deleteState.historicalDealCount === 0 && (
              <AlertDialogAction onClick={confirmDelete} disabled={isPending}>
                Supprimer
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
