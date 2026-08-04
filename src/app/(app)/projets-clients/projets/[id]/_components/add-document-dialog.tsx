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
import { addProjectDocument } from "@/lib/client-projects/actions";
import { DOCUMENT_TYPE_LABELS, type DocumentType } from "@/lib/client-projects/types";

export function AddDocumentDialog({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await addProjectDocument(formData);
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

          <div className="space-y-1.5">
            <Label htmlFor="doc-url">Lien</Label>
            <Input id="doc-url" name="externalUrl" type="url" placeholder="https://..." required />
            <p className="text-xs text-muted-foreground">Le dépôt direct de fichier arrivera dans une prochaine version.</p>
          </div>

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
