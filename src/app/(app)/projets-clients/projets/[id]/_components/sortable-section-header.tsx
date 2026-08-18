"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import type { ProfileRow } from "@/lib/crm/queries";
import type { ClientProjectSection } from "@/lib/client-projects/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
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
import { renameProjectSection, deleteProjectSection } from "@/lib/client-projects/actions";
import { CreateClientTaskDialog } from "./create-task-dialog";

function RenameSectionDialog({ section, projectId }: { section: ClientProjectSection; projectId: string }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await renameProjectSection(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Section renommée.");
      router.refresh();
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<DropdownMenuItem onSelect={(e) => e.preventDefault()}><Pencil className="size-4" />Renommer</DropdownMenuItem>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Renommer la section</DialogTitle>
        </DialogHeader>
        <form action={handleSubmit} className="space-y-4">
          <input type="hidden" name="id" value={section.id} />
          <input type="hidden" name="projectId" value={projectId} />
          <div className="space-y-1.5">
            <Label htmlFor={`section-rename-${section.id}`}>Nom</Label>
            <Input id={`section-rename-${section.id}`} name="name" defaultValue={section.name} required />
          </div>
          <Button type="submit" disabled={isPending} className="w-full">
            Enregistrer
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteSectionAction({ section, projectId }: { section: ClientProjectSection; projectId: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleDelete() {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("id", section.id);
      formData.set("projectId", projectId);
      const result = await deleteProjectSection(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Section supprimée.");
      router.refresh();
    });
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="text-destructive">
            <Trash2 className="size-4" />
            Supprimer
          </DropdownMenuItem>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Supprimer la section « {section.name} » ?</AlertDialogTitle>
          <AlertDialogDescription>
            Les tâches de cette section ne seront pas supprimées — elles resteront dans le projet sans section.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <AlertDialogAction disabled={isPending} onClick={handleDelete}>
            Supprimer
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function SortableSectionHeader({
  section,
  count,
  blockedCount = 0,
  projectId,
  profiles,
  headerClassName,
}: {
  section: ClientProjectSection;
  count: number;
  blockedCount?: number;
  projectId: string;
  profiles: ProfileRow[];
  headerClassName?: string;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: `section:${section.id}` });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
      className="flex items-center justify-between"
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="flex size-6 items-center justify-center text-muted-foreground hover:text-foreground active:cursor-grabbing cursor-grab touch-none"
          title="Glisser pour réordonner la section"
        >
          <GripVertical className="size-4" />
        </button>
        <div>
          <h2 className={cn("text-sm font-semibold", headerClassName)}>{section.name}</h2>
          <p className="text-xs text-muted-foreground">
            {count} tâche{count !== 1 ? "s" : ""}
            {blockedCount > 0 && <span className="text-destructive"> · {blockedCount} bloquée{blockedCount !== 1 ? "s" : ""}</span>}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <CreateClientTaskDialog
          projectId={projectId}
          sectionId={section.id}
          profiles={profiles}
          triggerLabel="Ajouter une tâche"
          triggerVariant="ghost"
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="icon" aria-label={`Actions sur la section ${section.name}`}>
                <MoreHorizontal className="size-4" />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            <RenameSectionDialog section={section} projectId={projectId} />
            <DeleteSectionAction section={section} projectId={projectId} />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
