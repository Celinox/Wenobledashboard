"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ClientProjectStatusBadge, PriorityBadge } from "@/lib/client-projects/badges";
import {
  CLIENT_PROJECT_STATUS_LABELS,
  daysUntil,
  type ClientProject,
  type ClientProjectProgress,
} from "@/lib/client-projects/types";
import { setClientProjectStatus, updateClientProject, duplicateClientProject } from "@/lib/client-projects/actions";
import type { ProfileRow, ProspectRow } from "@/lib/crm/queries";
import { ClientProjectForm } from "../../../_components/project-form";

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

const DESTRUCTIVE_STATUSES = ["done", "abandoned", "archived"];

export function ClientProjectHeader({
  project,
  progress,
  profiles,
  prospects,
}: {
  project: ClientProject;
  progress: ClientProjectProgress;
  profiles: ProfileRow[];
  prospects: ProspectRow[];
}) {
  const [isPending, startTransition] = useTransition();
  const [confirmStatus, setConfirmStatus] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const router = useRouter();

  function applyStatus(status: string) {
    const formData = new FormData();
    formData.set("id", project.id);
    formData.set("status", status);
    startTransition(async () => {
      const result = await setClientProjectStatus(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Statut mis à jour.");
      router.refresh();
    });
  }

  function handleStatusRequest(status: string) {
    if (DESTRUCTIVE_STATUSES.includes(status)) {
      setConfirmStatus(status);
      return;
    }
    applyStatus(status);
  }

  function handleDuplicate() {
    const formData = new FormData();
    formData.set("id", project.id);
    startTransition(async () => {
      const result = await duplicateClientProject(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Projet dupliqué (structure uniquement).");
      if (result.projectId) router.push(`/projets-clients/projets/${result.projectId}`);
    });
  }

  const remaining = daysUntil(project.due_date);
  const clientLabel = project.client
    ? project.client.company || `${project.client.first_name} ${project.client.last_name}`
    : "—";

  return (
    <div className="space-y-4 border-b border-border pb-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <h1 className="font-heading text-2xl font-bold text-foreground">{project.name}</h1>
            <ClientProjectStatusBadge status={project.status} />
            <PriorityBadge priority={project.priority} />
          </div>
          <p className="text-sm text-muted-foreground">
            Client : <span className="text-foreground">{clientLabel}</span>
          </p>
          {project.objective && <p className="max-w-2xl text-sm text-muted-foreground">{project.objective}</p>}
        </div>

        <div className="flex items-center gap-2">
          {project.client && (
            <Button variant="outline" size="sm" render={<Link href="/crm/prospects" />}>
              Ouvrir la fiche client
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" size="icon-sm" aria-label="Actions du projet">
                  <MoreHorizontal className="size-4" />
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setEditOpen(true)}>Modifier</DropdownMenuItem>
              <DropdownMenuItem onClick={handleDuplicate} disabled={isPending}>
                Dupliquer (structure uniquement)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleStatusRequest("waiting_client")}>
                Mettre en attente client
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => handleStatusRequest("done")}>Terminer</DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleStatusRequest("abandoned")}>Abandonner</DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleStatusRequest("archived")}>Archiver</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-6 text-sm">
        {project.owner && (
          <div className="flex items-center gap-2">
            <Avatar size="sm">
              {project.owner.avatar_url && <AvatarImage src={project.owner.avatar_url} alt="" />}
              <AvatarFallback className="bg-accent-orange text-white text-xs">
                {initials(project.owner.full_name || project.owner.email || "?")}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="font-medium text-foreground">{project.owner.full_name || project.owner.email}</p>
              <p className="text-xs text-muted-foreground">Responsable du projet</p>
            </div>
          </div>
        )}

        <div>
          <p className="font-medium text-foreground">{progress.percent}%</p>
          <p className="text-xs text-muted-foreground">
            {progress.done}/{progress.totalActive} tâches
          </p>
        </div>

        {project.due_date && (
          <div>
            <p className="font-medium text-foreground">{new Date(project.due_date).toLocaleDateString("fr-FR")}</p>
            <p className="text-xs text-muted-foreground">
              {remaining !== null && remaining < 0 ? `${Math.abs(remaining)}j de retard` : `${remaining}j restants`}
            </p>
          </div>
        )}

        {progress.blocked > 0 && (
          <div>
            <p className="font-medium text-destructive">{progress.blocked}</p>
            <p className="text-xs text-muted-foreground">bloquée(s)</p>
          </div>
        )}
      </div>

      <div className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-surface-subtle">
        <div className="h-full bg-accent-orange" style={{ width: `${progress.percent}%` }} />
      </div>

      <Dialog open={!!confirmStatus} onOpenChange={(open) => !open && setConfirmStatus(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Confirmer : {confirmStatus ? CLIENT_PROJECT_STATUS_LABELS[confirmStatus as keyof typeof CLIENT_PROJECT_STATUS_LABELS] : ""}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Cette action change le statut du projet vers un état terminal. Le responsable doit confirmer explicitement —
            rien n&apos;est automatique. Confirmer ?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmStatus(null)}>
              Annuler
            </Button>
            <Button
              disabled={isPending}
              onClick={() => {
                if (confirmStatus) applyStatus(confirmStatus);
                setConfirmStatus(null);
              }}
            >
              Confirmer
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Modifier le projet</DialogTitle>
          </DialogHeader>
          <ClientProjectForm
            action={updateClientProject}
            profiles={profiles}
            prospects={prospects}
            projectId={project.id}
            submitLabel="Enregistrer"
            onSuccess={() => setEditOpen(false)}
            defaultValues={{
              name: project.name,
              description: project.description ?? undefined,
              objective: project.objective ?? undefined,
              expectedOutcome: project.expected_outcome ?? undefined,
              priority: project.priority,
              clientId: project.client_id,
              projectOwnerUserId: project.project_owner_user_id,
              startDate: project.start_date ?? undefined,
              dueDate: project.due_date ?? undefined,
              visibility: project.visibility,
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
