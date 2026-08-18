"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Flag, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { EmptyState } from "@/components/crm/empty-state";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MilestoneStatusBadge, ClientTaskStatusBadge } from "@/lib/client-projects/badges";
import {
  MILESTONE_STATUS_LABELS,
  isMilestoneLate,
  type ClientProjectMilestone,
  type ClientProjectTask,
  type MilestoneStatus,
} from "@/lib/client-projects/types";
import type { ProfileRow } from "@/lib/crm/queries";
import { createMilestone, linkTaskToMilestone, setMilestoneStatus, unlinkTaskFromMilestone, updateMilestone } from "@/lib/client-projects/actions";

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

export function MilestonesTab({
  projectId,
  milestones,
  tasks,
  profiles,
  onOpenTask,
}: {
  projectId: string;
  milestones: ClientProjectMilestone[];
  tasks: ClientProjectTask[];
  profiles: ProfileRow[];
  onOpenTask: (taskId: string) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ClientProjectMilestone | null>(null);
  const [closing, setClosing] = useState<ClientProjectMilestone | null>(null);
  const [validationComment, setValidationComment] = useState("");
  const router = useRouter();

  function handleEdit(formData: FormData) {
    formData.set("projectId", projectId);
    startTransition(async () => {
      const result = await updateMilestone(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Jalon mis à jour.");
      setEditing(null);
      router.refresh();
    });
  }

  function handleCreate(formData: FormData) {
    formData.set("projectId", projectId);
    startTransition(async () => {
      const result = await createMilestone(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Jalon créé.");
      setOpen(false);
      router.refresh();
    });
  }

  function handleStatus(milestone: ClientProjectMilestone, status: MilestoneStatus) {
    if (status === "reached") {
      setClosing(milestone);
      return;
    }
    const fd = new FormData();
    fd.set("id", milestone.id);
    fd.set("projectId", projectId);
    fd.set("status", status);
    startTransition(async () => {
      const result = await setMilestoneStatus(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function confirmReached() {
    if (!closing) return;
    const fd = new FormData();
    fd.set("id", closing.id);
    fd.set("projectId", projectId);
    fd.set("status", "reached");
    if (validationComment.trim()) fd.set("validationComment", validationComment.trim());
    startTransition(async () => {
      const result = await setMilestoneStatus(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Jalon atteint.");
      setClosing(null);
      setValidationComment("");
      router.refresh();
    });
  }

  function handleLinkTask(milestone: ClientProjectMilestone, taskId: string) {
    const fd = new FormData();
    fd.set("milestoneId", milestone.id);
    fd.set("taskId", taskId);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await linkTaskToMilestone(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function handleUnlinkTask(milestone: ClientProjectMilestone, taskId: string) {
    const fd = new FormData();
    fd.set("milestoneId", milestone.id);
    fd.set("taskId", taskId);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await unlinkTaskFromMilestone(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button size="sm"><Plus className="size-4" />Créer un jalon</Button>} />
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Créer un jalon</DialogTitle>
            </DialogHeader>
            <form action={handleCreate} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ms-name">Nom</Label>
                <Input id="ms-name" name="name" placeholder="Ex. Livraison de la V1" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ms-description">Description</Label>
                <Textarea id="ms-description" name="description" rows={2} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ms-owner">Responsable</Label>
                  <Select name="ownerUserId">
                    <SelectTrigger id="ms-owner" className="w-full">
                      <SelectValue placeholder="Non assigné">
                        {(value: string | null) => {
                          if (!value || value === "none") return "Non assigné";
                          const p = profiles.find((pr) => pr.id === value);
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
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ms-due">Date cible</Label>
                  <Input id="ms-due" name="dueDate" type="date" />
                </div>
              </div>
              <Button type="submit" disabled={isPending} className="w-full">
                Créer le jalon
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {milestones.length === 0 ? (
        <EmptyState icon={Flag} title="Aucun jalon" description="Crée un jalon pour marquer une étape clé du projet." />
      ) : (
        <div className="space-y-3">
          {milestones.map((milestone) => {
            const late = isMilestoneLate(milestone.due_date, milestone.status);
            const linkedTasks = tasks.filter((t) => milestone.taskIds.includes(t.id));
            const linkableTasks = tasks.filter((t) => !milestone.taskIds.includes(t.id));
            return (
              <div key={milestone.id} className="space-y-2 rounded-md border border-accent-purple/30 bg-accent-purple/5 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Flag className="mt-0.5 size-4 shrink-0 text-accent-purple" />
                    <div>
                      <p className="text-sm font-medium text-foreground">{milestone.name}</p>
                      {milestone.description && <p className="text-sm text-muted-foreground">{milestone.description}</p>}
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {milestone.owner && (
                          <span className="flex items-center gap-1">
                            <Avatar size="sm">
                              {milestone.owner.avatar_url && <AvatarImage src={milestone.owner.avatar_url} alt="" />}
                              <AvatarFallback className="bg-accent-purple text-[10px] text-white">
                                {initials(milestone.owner.full_name || milestone.owner.email || "?")}
                              </AvatarFallback>
                            </Avatar>
                            {milestone.owner.full_name || milestone.owner.email}
                          </span>
                        )}
                        {milestone.due_date && (
                          <span className={late ? "text-destructive" : undefined}>
                            Cible : {new Date(milestone.due_date).toLocaleDateString("fr-FR")}
                          </span>
                        )}
                        {milestone.completed_at && (
                          <span>Atteint le {new Date(milestone.completed_at).toLocaleDateString("fr-FR")}</span>
                        )}
                      </div>
                      {milestone.validation_comment && (
                        <p className="mt-1 rounded bg-surface-subtle px-2 py-1 text-xs">{milestone.validation_comment}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <MilestoneStatusBadge status={late ? "late" : milestone.status} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Modifier le jalon ${milestone.name}`}
                      onClick={() => setEditing(milestone)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pl-6">
                  <Select value={milestone.status} onValueChange={(v) => v && handleStatus(milestone, v as MilestoneStatus)} disabled={isPending}>
                    <SelectTrigger className="w-40">
                      <SelectValue placeholder="Statut">
                        {(value: string | null) => MILESTONE_STATUS_LABELS[(value as MilestoneStatus) ?? "upcoming"]}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(MILESTONE_STATUS_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {linkableTasks.length > 0 && (
                    <Select value="" onValueChange={(v) => v && handleLinkTask(milestone, v)} disabled={isPending}>
                      <SelectTrigger className="w-56">
                        <SelectValue placeholder="Associer une tâche">{() => "Associer une tâche"}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {linkableTasks.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {linkedTasks.length > 0 && (
                  <div className="space-y-1 pl-6">
                    {linkedTasks.map((t) => (
                      <div key={t.id} className="flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-sm">
                        <button type="button" onClick={() => onOpenTask(t.id)} className="min-w-0 flex-1 truncate text-left hover:underline">
                          {t.title}
                        </button>
                        <ClientTaskStatusBadge status={t.status} />
                        <button type="button" onClick={() => handleUnlinkTask(milestone, t.id)} disabled={isPending}>
                          <X className="size-3.5 text-muted-foreground hover:text-destructive" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modifier le jalon</DialogTitle>
          </DialogHeader>
          {editing && (
            <form action={handleEdit} className="space-y-4">
              <input type="hidden" name="id" value={editing.id} />
              <div className="space-y-1.5">
                <Label htmlFor="ms-edit-name">Nom</Label>
                <Input id="ms-edit-name" name="name" defaultValue={editing.name} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ms-edit-description">Description</Label>
                <Textarea id="ms-edit-description" name="description" rows={2} defaultValue={editing.description ?? ""} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ms-edit-owner">Responsable</Label>
                  <Select name="ownerUserId" defaultValue={editing.owner_user_id ?? "none"}>
                    <SelectTrigger id="ms-edit-owner" className="w-full">
                      <SelectValue placeholder="Non assigné">
                        {(value: string | null) => {
                          if (!value || value === "none") return "Non assigné";
                          const p = profiles.find((pr) => pr.id === value);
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
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ms-edit-due">Date cible</Label>
                  <Input id="ms-edit-due" name="dueDate" type="date" defaultValue={editing.due_date ?? ""} />
                </div>
              </div>
              <Button type="submit" disabled={isPending} className="w-full">
                Enregistrer
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!closing} onOpenChange={(v) => !v && setClosing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Marquer « {closing?.name} » comme atteint</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ms-validation">Commentaire de validation (facultatif)</Label>
              <Textarea id="ms-validation" value={validationComment} onChange={(e) => setValidationComment(e.target.value)} rows={3} />
            </div>
            <Button onClick={confirmReached} disabled={isPending} className="w-full">
              Confirmer
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
