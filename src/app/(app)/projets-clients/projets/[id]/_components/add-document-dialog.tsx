"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { addProjectDocument, uploadTaskDocument } from "@/lib/client-projects/actions";
import { DOCUMENT_TYPE_LABELS, type DocumentType } from "@/lib/client-projects/types";
import { cn } from "@/lib/utils";

// Réutilise le même mécanisme d'upload sécurisé que les documents de tâche
// (whitelist MIME, taille max, nom assaini, bucket privé) plutôt que d'en
// réinventer un — le lien externe reste une alternative, pas la seule option.
export function AddDocumentDialog({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"upload" | "link">("upload");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const result = mode === "upload" ? await uploadTaskDocument(formData) : await addProjectDocument(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Document ajouté.");
      router.refresh();
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <Plus className="size-4" />
            Ajouter un document
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajouter un document</DialogTitle>
        </DialogHeader>

        <div className="flex gap-1 rounded-lg border border-border p-1 text-sm">
          <button
            type="button"
            onClick={() => setMode("upload")}
            className={cn("flex-1 rounded-md px-2 py-1.5", mode === "upload" ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
          >
            Téléverser un fichier
          </button>
          <button
            type="button"
            onClick={() => setMode("link")}
            className={cn("flex-1 rounded-md px-2 py-1.5", mode === "link" ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
          >
            Lien externe
          </button>
        </div>

        <form action={handleSubmit} className="space-y-4">
          <input type="hidden" name="projectId" value={projectId} />

          <div className="space-y-1.5">
            <Label htmlFor="doc-name">Nom</Label>
            <Input id="doc-name" name="name" placeholder="Ex. Devis signé" required />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="doc-type">Type</Label>
            <Select name="documentType" defaultValue="other">
              <SelectTrigger id="doc-type" className="w-full">
                <SelectValue placeholder="Autre">
                  {(value: string | null) => DOCUMENT_TYPE_LABELS[(value as DocumentType) ?? "other"]}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.entries(DOCUMENT_TYPE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {mode === "upload" ? (
            <div className="space-y-1.5">
              <Label htmlFor="doc-file">Fichier</Label>
              <Input id="doc-file" name="file" type="file" required />
              <p className="text-xs text-muted-foreground">25 Mo maximum. Types courants (images, PDF, Office, CSV, ZIP).</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="doc-url">Lien</Label>
              <Input id="doc-url" name="externalUrl" type="url" placeholder="https://..." required />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="doc-description">Description (facultatif)</Label>
            <Textarea id="doc-description" name="description" rows={2} />
          </div>

          <Button type="submit" disabled={isPending} className="w-full">
            Ajouter
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
