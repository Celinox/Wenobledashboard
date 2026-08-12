"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createEmailTemplate, deleteEmailTemplate, updateEmailTemplate } from "@/lib/email/template-actions";
import type { EmailTemplate } from "@/lib/email/templates";

function TemplateFormDialog({
  template,
  open,
  onOpenChange,
}: {
  template?: EmailTemplate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function submit(formData: FormData) {
    if (template) formData.set("id", template.id);
    startTransition(async () => {
      const result = template ? await updateEmailTemplate(formData) : await createEmailTemplate(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(template ? "Modèle mis à jour." : "Modèle créé.");
      router.refresh();
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{template ? "Modifier le modèle" : "Nouveau modèle"}</DialogTitle>
        </DialogHeader>
        <form action={submit} className="contents">
          <div className="space-y-3">
            <Input name="name" placeholder="Nom (ex. Relance commerciale)" defaultValue={template?.name ?? ""} required autoFocus />
            <Input name="subject" placeholder="Objet" defaultValue={template?.subject ?? ""} required />
            <Textarea name="body" placeholder="Corps du message" defaultValue={template?.body ?? ""} rows={8} required />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={isPending} onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={isPending} className="min-w-28">
              {isPending ? "Enregistrement…" : template ? "Enregistrer" : "Créer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TemplatesView({ templates }: { templates: EmailTemplate[] }) {
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<EmailTemplate | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function remove(id: string) {
    const fd = new FormData();
    fd.set("id", id);
    startTransition(async () => {
      const result = await deleteEmailTemplate(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Modèle supprimé.");
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-3">
      <Button size="sm" onClick={() => setShowCreate(true)}>
        <Plus className="size-3.5" /> Nouveau modèle
      </Button>

      {templates.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun modèle pour l&apos;instant.</p>
      ) : (
        <div className="space-y-2">
          {templates.map((t) => (
            <div key={t.id} className="rounded-lg border border-border p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{t.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{t.subject}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => setEditing(t)} className="text-muted-foreground hover:text-foreground" aria-label="Modifier">
                    <Pencil className="size-3.5" />
                  </button>
                  <button type="button" onClick={() => remove(t.id)} disabled={isPending} className="text-muted-foreground hover:text-destructive" aria-label="Supprimer">
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{t.body}</p>
            </div>
          ))}
        </div>
      )}

      <TemplateFormDialog open={showCreate} onOpenChange={setShowCreate} />
      {editing && <TemplateFormDialog template={editing} open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)} />}
    </div>
  );
}
