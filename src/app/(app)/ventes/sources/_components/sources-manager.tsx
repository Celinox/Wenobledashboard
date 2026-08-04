"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowUp, ArrowDown, MoreHorizontal, Plus, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Source, SourceUsage } from "@/lib/crm/sources-queries";
import {
  createSource,
  updateSource,
  setSourceActive,
  reorderSources,
  deleteSource,
  mergeSources,
} from "@/lib/crm/sources";
import type { ProfileRow } from "@/lib/crm/queries";

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" }).format(
    new Date(iso)
  );
}

export function SourcesManager({
  sources,
  usage,
  profiles,
}: {
  sources: Source[];
  usage: Record<string, SourceUsage>;
  profiles: ProfileRow[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [reorderMode, setReorderMode] = useState(false);
  const [orderedSources, setOrderedSources] = useState(sources);

  function run(promise: Promise<{ error?: string; success?: boolean }>, successMessage?: string) {
    startTransition(async () => {
      const result = await promise;
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      if (successMessage) toast.success(successMessage);
      router.refresh();
    });
  }

  function move(index: number, direction: "up" | "down") {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= orderedSources.length) return;
    const next = [...orderedSources];
    [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
    setOrderedSources(next);
    run(reorderSources(next.map((s) => s.id)));
  }

  const displayedSources = reorderMode ? orderedSources : sources;
  const profileName = (id: string | null) => {
    if (!id) return "—";
    const p = profiles.find((pr) => pr.id === id);
    return p ? p.full_name || p.email : "—";
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant={reorderMode ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setOrderedSources(sources);
            setReorderMode((v) => !v);
          }}
        >
          {reorderMode ? "Terminer le tri" : "Trier les sources"}
        </Button>
        <CreateSourceDialog />
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-subtle text-xs text-muted-foreground">
              {reorderMode && <th className="w-16 px-3 py-2 text-left font-medium">Ordre</th>}
              <th className="px-3 py-2 text-left font-medium">Nom</th>
              <th className="px-3 py-2 text-left font-medium">Statut</th>
              <th className="px-3 py-2 text-right font-medium">Affaires</th>
              <th className="px-3 py-2 text-right font-medium">R1</th>
              <th className="px-3 py-2 text-right font-medium">Closings</th>
              <th className="px-3 py-2 text-left font-medium">Créée le</th>
              <th className="px-3 py-2 text-left font-medium">Créateur</th>
              <th className="w-10 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {displayedSources.map((source, index) => {
              const stats = usage[source.id] ?? { dealsCount: 0, r1Count: 0, closingCount: 0 };
              return (
                <tr key={source.id} className="border-b border-border last:border-0">
                  {reorderMode && (
                    <td className="px-3 py-2">
                      <div className="flex flex-col">
                        <button
                          type="button"
                          disabled={index === 0 || isPending}
                          onClick={() => move(index, "up")}
                          className="text-muted-foreground hover:text-foreground disabled:opacity-30"
                          aria-label="Monter"
                        >
                          <ArrowUp className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === displayedSources.length - 1 || isPending}
                          onClick={() => move(index, "down")}
                          className="text-muted-foreground hover:text-foreground disabled:opacity-30"
                          aria-label="Descendre"
                        >
                          <ArrowDown className="size-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                  <td className="px-3 py-2 font-medium">
                    {source.name}
                    {source.description && (
                      <p className="font-normal text-xs text-muted-foreground">{source.description}</p>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant={source.is_active ? "secondary" : "outline"} className="text-[10px]">
                      {source.is_active ? "Active" : "Archivée"}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right">{stats.dealsCount}</td>
                  <td className="px-3 py-2 text-right">{stats.r1Count}</td>
                  <td className="px-3 py-2 text-right">{stats.closingCount}</td>
                  <td className="px-3 py-2 text-muted-foreground">{formatDate(source.created_at)}</td>
                  <td className="px-3 py-2 text-muted-foreground">{profileName(source.created_by)}</td>
                  <td className="px-3 py-2">
                    <SourceRowMenu
                      source={source}
                      dealsCount={stats.dealsCount}
                      otherActiveSources={sources.filter((s) => s.id !== source.id && s.is_active)}
                      onRun={run}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CreateSourceDialog() {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await createSource(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Source créée");
      router.refresh();
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus className="size-4" />
            Ajouter une source
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvelle source</DialogTitle>
        </DialogHeader>
        <form action={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="source-name">Nom</Label>
            <Input id="source-name" name="name" placeholder="Ex. LinkedIn organique" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="source-description">Description (optionnel)</Label>
            <Textarea id="source-description" name="description" rows={2} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={isPending} className="w-full">
              Créer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SourceRowMenu({
  source,
  dealsCount,
  otherActiveSources,
  onRun,
}: {
  source: Source;
  dealsCount: number;
  otherActiveSources: Source[];
  onRun: (promise: Promise<{ error?: string; success?: boolean }>, successMessage?: string) => void;
}) {
  const [renameOpen, setRenameOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState<string | undefined>();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon">
              <MoreHorizontal className="size-4" />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onClick={() => setRenameOpen(true)}>Renommer</DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              const fd = new FormData();
              fd.set("id", source.id);
              fd.set("active", String(!source.is_active));
              onRun(setSourceActive(fd), source.is_active ? "Source archivée" : "Source réactivée");
            }}
          >
            {source.is_active ? "Archiver" : "Réactiver"}
          </DropdownMenuItem>
          {otherActiveSources.length > 0 && (
            <DropdownMenuItem onClick={() => setMergeOpen(true)}>
              <ArrowLeftRight className="size-4" />
              Fusionner avec une autre source
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            variant="destructive"
            disabled={dealsCount > 0}
            title={
              dealsCount > 0
                ? `Utilisée par ${dealsCount} affaire(s) : remplace ou archive-la d'abord.`
                : undefined
            }
            onClick={() => dealsCount === 0 && setDeleteOpen(true)}
          >
            Supprimer
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modifier « {source.name} »</DialogTitle>
          </DialogHeader>
          <form
            action={(fd) => {
              fd.set("id", source.id);
              onRun(updateSource(fd), "Source modifiée");
              setRenameOpen(false);
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor={`rename-${source.id}`}>Nom</Label>
              <Input id={`rename-${source.id}`} name="name" defaultValue={source.name} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`rename-desc-${source.id}`}>Description</Label>
              <Textarea
                id={`rename-desc-${source.id}`}
                name="description"
                defaultValue={source.description ?? ""}
                rows={2}
              />
            </div>
            <DialogFooter>
              <Button type="submit" className="w-full">
                Enregistrer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Fusionner « {source.name} »</DialogTitle>
            <DialogDescription>
              {dealsCount > 0
                ? `${dealsCount} affaire${dealsCount > 1 ? "s" : ""} seront réattribuées à la source principale choisie. « ${source.name} » sera ensuite archivée.`
                : `« ${source.name} » sera archivée après la fusion (aucune affaire à réattribuer).`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>Source principale</Label>
            <Select value={mergeTargetId} onValueChange={(v) => setMergeTargetId(v ?? undefined)}>
              <SelectTrigger>
                <SelectValue placeholder="Choisir la source principale">
                  {(value: string | null) =>
                    otherActiveSources.find((s) => s.id === value)?.name ?? "Choisir la source principale"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {otherActiveSources.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              disabled={!mergeTargetId}
              onClick={() => {
                const fd = new FormData();
                fd.set("sourceId", source.id);
                fd.set("targetId", mergeTargetId!);
                onRun(mergeSources(fd), "Sources fusionnées");
                setMergeOpen(false);
              }}
              className="w-full"
            >
              Confirmer la fusion
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer « {source.name} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette source n&apos;est utilisée par aucune affaire. La suppression est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const fd = new FormData();
                fd.set("id", source.id);
                onRun(deleteSource(fd), "Source supprimée");
                setDeleteOpen(false);
              }}
            >
              Supprimer définitivement
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
