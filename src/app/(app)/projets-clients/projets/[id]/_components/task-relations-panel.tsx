"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertTriangle, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DependencyBlockedIndicator } from "@/lib/client-projects/badges";
import {
  BLOCKER_SEVERITY_LABELS,
  BLOCKER_STATUS_LABELS,
  BLOCKER_TYPE_LABELS,
  CLIENT_TASK_STATUS_LABELS,
  OPEN_BLOCKER_STATUSES,
  type BlockerSeverity,
  type BlockerStatus,
  type BlockerType,
  type ClientProjectBlocker,
  type ClientProjectTask,
  type ClientTaskStatus,
  type DependencyCancelledDecision,
} from "@/lib/client-projects/types";
import {
  createBlocker,
  createTaskDependency,
  forceStartClientTask,
  removeTaskDependency,
  resolveCancelledDependency,
  setBlockerStatus,
} from "@/lib/client-projects/actions";

type DependencyEntry = {
  dependencyId: string;
  cancelledDecision: DependencyCancelledDecision | null;
  task: {
    id: string;
    title: string;
    status: ClientTaskStatus;
    due_date: string | null;
    assignee: { full_name: string | null; email: string | null } | null;
  } | null;
};

export function TaskRelationsPanel({
  taskId,
  projectId,
  dependencyBlocked,
  blockedBy,
  blocks,
  blockers,
  otherProjectTasks,
  onChanged,
  onOpenTask,
}: {
  taskId: string;
  projectId: string;
  dependencyBlocked: boolean;
  blockedBy: DependencyEntry[];
  blocks: DependencyEntry[];
  blockers: ClientProjectBlocker[];
  otherProjectTasks: ClientProjectTask[];
  onChanged: () => void;
  onOpenTask: (taskId: string) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [openDependency, setOpenDependency] = useState(false);
  const [openBlocker, setOpenBlocker] = useState(false);
  const [openForceStart, setOpenForceStart] = useState(false);
  const [forceJustification, setForceJustification] = useState("");
  const [resolvingCancelled, setResolvingCancelled] = useState<DependencyEntry | null>(null);
  const [resolvingBlocker, setResolvingBlocker] = useState<ClientProjectBlocker | null>(null);
  const [resolveStatus, setResolveStatus] = useState<BlockerStatus>("resolved");
  const [resolution, setResolution] = useState("");

  function handleCreateDependency(formData: FormData) {
    formData.set("taskId", taskId);
    formData.set("projectId", projectId);
    startTransition(async () => {
      const result = await createTaskDependency(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Dépendance créée.");
      setOpenDependency(false);
      onChanged();
    });
  }

  function handleRemoveDependency(id: string) {
    const fd = new FormData();
    fd.set("id", id);
    fd.set("taskId", taskId);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await removeTaskDependency(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      onChanged();
    });
  }

  function handleResolveCancelled(decision: DependencyCancelledDecision) {
    if (!resolvingCancelled) return;
    const fd = new FormData();
    fd.set("dependencyId", resolvingCancelled.dependencyId);
    fd.set("decision", decision);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await resolveCancelledDependency(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Décision enregistrée.");
      setResolvingCancelled(null);
      onChanged();
    });
  }

  function handleForceStart() {
    if (!forceJustification.trim()) {
      toast.error("Une justification est requise.");
      return;
    }
    const fd = new FormData();
    fd.set("id", taskId);
    fd.set("justification", forceJustification.trim());
    startTransition(async () => {
      const result = await forceStartClientTask(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Démarrage forcé.");
      setOpenForceStart(false);
      setForceJustification("");
      onChanged();
    });
  }

  function handleCreateBlocker(formData: FormData) {
    formData.set("projectId", projectId);
    formData.set("taskId", taskId);
    startTransition(async () => {
      const result = await createBlocker(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Blocage déclaré.");
      setOpenBlocker(false);
      onChanged();
    });
  }

  function handleResolve() {
    if (!resolvingBlocker) return;
    if (!resolution.trim()) {
      toast.error("Une courte explication est requise pour clore ce blocage.");
      return;
    }
    const fd = new FormData();
    fd.set("id", resolvingBlocker.id);
    fd.set("projectId", projectId);
    fd.set("status", resolveStatus);
    fd.set("resolution", resolution.trim());
    startTransition(async () => {
      const result = await setBlockerStatus(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Blocage clos.");
      setResolvingBlocker(null);
      setResolution("");
      onChanged();
    });
  }

  const openBlockers = blockers.filter((b) => OPEN_BLOCKER_STATUSES.includes(b.status));
  const closedBlockers = blockers.filter((b) => !OPEN_BLOCKER_STATUSES.includes(b.status));

  const doneCount = blockedBy.filter((d) => d.task?.status === "done").length;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Dépendances</h3>
          <Dialog open={openDependency} onOpenChange={setOpenDependency}>
            <DialogTrigger render={<Button variant="ghost" size="sm"><Plus className="size-4" />Ajouter</Button>} />
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Créer une dépendance</DialogTitle>
              </DialogHeader>
              {otherProjectTasks.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune autre tâche dans ce projet.</p>
              ) : (
                <form action={handleCreateDependency} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="dep-type">Type de dépendance</Label>
                    <Select name="dependencyType" defaultValue="blocks">
                      <SelectTrigger id="dep-type" className="w-full">
                        <SelectValue placeholder="Est bloquée par">
                          {(value: string | null) =>
                            value === "blocked_by" ? "Bloque une autre tâche" : "Est bloquée par une autre tâche"
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="blocks">Est bloquée par (doit être terminée avant)</SelectItem>
                        <SelectItem value="blocked_by">Bloque (peut démarrer après)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="dep-task">Tâche concernée</Label>
                    <Select name="dependsOnTaskId">
                      <SelectTrigger id="dep-task" className="w-full">
                        <SelectValue placeholder="Choisir une tâche">
                          {(value: string | null) => otherProjectTasks.find((t) => t.id === value)?.title ?? "Choisir une tâche"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {otherProjectTasks.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button type="submit" disabled={isPending} className="w-full">
                    Créer la dépendance
                  </Button>
                </form>
              )}
            </DialogContent>
          </Dialog>
        </div>

        {blockedBy.length === 0 && blocks.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune dépendance.</p>
        ) : (
          <div className="space-y-3">
            {blockedBy.length > 0 && (
              <p className="text-xs font-medium text-muted-foreground">
                {doneCount === blockedBy.length
                  ? "Toutes les dépendances sont terminées"
                  : `${doneCount} dépendance${doneCount !== 1 ? "s" : ""} sur ${blockedBy.length} terminée${doneCount !== 1 ? "s" : ""}`}
              </p>
            )}

            {dependencyBlocked && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2.5">
                <DependencyBlockedIndicator count={blockedBy.length - doneCount} />
                <Dialog open={openForceStart} onOpenChange={setOpenForceStart}>
                  <DialogTrigger render={<Button variant="outline" size="sm">Forcer le démarrage</Button>} />
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Forcer le démarrage</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                      <p className="text-sm text-muted-foreground">
                        Action exceptionnelle réservée au responsable du projet ou à un administrateur du workspace. Les
                        dépendances ne sont pas supprimées et l&apos;action est enregistrée dans l&apos;historique.
                      </p>
                      <div className="space-y-1.5">
                        <Label htmlFor="force-justification">Justification (requise)</Label>
                        <Textarea
                          id="force-justification"
                          value={forceJustification}
                          onChange={(e) => setForceJustification(e.target.value)}
                          rows={3}
                        />
                      </div>
                      <Button onClick={handleForceStart} disabled={isPending} className="w-full">
                        Confirmer le démarrage forcé
                      </Button>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
            )}

            {blockedBy.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Cette tâche est bloquée par :</p>
                {blockedBy.map((dep) =>
                  dep.task ? (
                    <div
                      key={dep.dependencyId}
                      className={`flex items-start gap-2 rounded-md border p-2.5 text-sm ${
                        dep.task.status === "done" ? "border-border" : "border-destructive/30 bg-destructive/5"
                      }`}
                    >
                      {dep.task.status !== "done" && <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />}
                      <div className="min-w-0 flex-1">
                        <button type="button" onClick={() => onOpenTask(dep.task!.id)} className="truncate font-medium hover:underline">
                          {dep.task.title}
                        </button>
                        {dep.task.status !== "done" && (
                          <p className="text-xs text-muted-foreground">
                            {CLIENT_TASK_STATUS_LABELS[dep.task.status]}
                            {dep.task.assignee && ` · ${dep.task.assignee.full_name || dep.task.assignee.email}`}
                            {dep.task.due_date && ` · échéance ${new Date(dep.task.due_date).toLocaleDateString("fr-FR")}`}
                          </p>
                        )}
                        {dep.task.status === "cancelled" && !dep.cancelledDecision && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded bg-surface-subtle p-1.5">
                            <span className="text-xs text-muted-foreground">Tâche bloquante annulée — décision requise :</span>
                            <Button size="sm" variant="ghost" onClick={() => setResolvingCancelled(dep)}>
                              Décider
                            </Button>
                          </div>
                        )}
                        {dep.cancelledDecision && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Décision : {dep.cancelledDecision === "removed" ? "dépendance retirée" : dep.cancelledDecision === "accepted" ? "considérée comme satisfaite" : "tâche maintenue bloquée"}
                          </p>
                        )}
                      </div>
                      <button type="button" onClick={() => handleRemoveDependency(dep.dependencyId)} disabled={isPending}>
                        <X className="size-3.5 text-muted-foreground hover:text-destructive" />
                      </button>
                    </div>
                  ) : null
                )}
              </div>
            )}
            {blocks.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Cette tâche bloque :</p>
                {blocks.map((dep) =>
                  dep.task ? (
                    <div key={dep.dependencyId} className="flex items-center gap-2 rounded-md border border-border p-2.5 text-sm">
                      <button type="button" onClick={() => onOpenTask(dep.task!.id)} className="min-w-0 flex-1 truncate text-left hover:underline">
                        {dep.task.title}
                      </button>
                      <button type="button" onClick={() => handleRemoveDependency(dep.dependencyId)} disabled={isPending}>
                        <X className="size-3.5 text-muted-foreground hover:text-destructive" />
                      </button>
                    </div>
                  ) : null
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Blocages</h3>
          <Dialog open={openBlocker} onOpenChange={setOpenBlocker}>
            <DialogTrigger render={<Button variant="ghost" size="sm"><Plus className="size-4" />Déclarer un blocage</Button>} />
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Déclarer un blocage</DialogTitle>
              </DialogHeader>
              <form action={handleCreateBlocker} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="bl-title">Titre</Label>
                  <Input id="bl-title" name="title" required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bl-description">Description</Label>
                  <Textarea id="bl-description" name="description" rows={2} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="bl-type">Type</Label>
                    <Select name="blockerType" defaultValue="other">
                      <SelectTrigger id="bl-type" className="w-full">
                        <SelectValue placeholder="Autre">
                          {(value: string | null) => BLOCKER_TYPE_LABELS[(value as BlockerType) ?? "other"]}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(BLOCKER_TYPE_LABELS).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="bl-severity">Gravité</Label>
                    <Select name="severity" defaultValue="medium">
                      <SelectTrigger id="bl-severity" className="w-full">
                        <SelectValue placeholder="Moyenne">
                          {(value: string | null) => BLOCKER_SEVERITY_LABELS[(value as BlockerSeverity) ?? "medium"]}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(BLOCKER_SEVERITY_LABELS).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bl-impact">Impact</Label>
                  <Textarea id="bl-impact" name="impact" rows={2} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bl-next">Prochaine action</Label>
                  <Input id="bl-next" name="nextAction" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bl-target">Date cible de résolution</Label>
                  <Input id="bl-target" name="targetResolutionDate" type="date" />
                </div>
                <Button type="submit" disabled={isPending} className="w-full">
                  Déclarer le blocage
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {blockers.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun blocage déclaré.</p>
        ) : (
          <div className="space-y-2">
            {[...openBlockers, ...closedBlockers].map((b) => (
              <div key={b.id} className="space-y-1.5 rounded-md border border-border p-2.5 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">{b.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {BLOCKER_TYPE_LABELS[b.blocker_type]} · {BLOCKER_SEVERITY_LABELS[b.severity]} · {BLOCKER_STATUS_LABELS[b.status]}
                    </p>
                  </div>
                  {OPEN_BLOCKER_STATUSES.includes(b.status) && (
                    <Button variant="ghost" size="sm" onClick={() => setResolvingBlocker(b)}>
                      Clore
                    </Button>
                  )}
                </div>
                {b.description && <p className="text-muted-foreground">{b.description}</p>}
                {b.resolution && (
                  <p className="rounded bg-surface-subtle px-2 py-1 text-xs">
                    <span className="font-medium">Résolution :</span> {b.resolution}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={!!resolvingBlocker} onOpenChange={(v) => !v && setResolvingBlocker(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clore le blocage « {resolvingBlocker?.title} »</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="bl-resolve-status">Statut final</Label>
              <Select value={resolveStatus} onValueChange={(v) => v && setResolveStatus(v as BlockerStatus)}>
                <SelectTrigger id="bl-resolve-status" className="w-full">
                  <SelectValue placeholder="Résolu">
                    {(value: string | null) => BLOCKER_STATUS_LABELS[(value as BlockerStatus) ?? "resolved"]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="resolved">Résolu</SelectItem>
                  <SelectItem value="accepted">Accepté</SelectItem>
                  <SelectItem value="abandoned">Abandonné</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bl-resolution">Explication (requise)</Label>
              <Textarea id="bl-resolution" value={resolution} onChange={(e) => setResolution(e.target.value)} rows={3} />
            </div>
            <Button onClick={handleResolve} disabled={isPending} className="w-full">
              Confirmer
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!resolvingCancelled} onOpenChange={(v) => !v && setResolvingCancelled(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dépendance annulée : « {resolvingCancelled?.task?.title} »</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              La tâche bloquante a été annulée. Une décision explicite est requise — elle ne peut jamais être considérée
              automatiquement comme satisfaite.
            </p>
            <div className="space-y-2">
              <Button variant="outline" className="w-full justify-start" onClick={() => handleResolveCancelled("removed")} disabled={isPending}>
                Retirer la dépendance
              </Button>
              <Button variant="outline" className="w-full justify-start" onClick={() => handleResolveCancelled("accepted")} disabled={isPending}>
                Considérer exceptionnellement comme satisfaite
              </Button>
              <Button variant="outline" className="w-full justify-start" onClick={() => handleResolveCancelled("kept_blocked")} disabled={isPending}>
                Conserver la tâche bloquée
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
