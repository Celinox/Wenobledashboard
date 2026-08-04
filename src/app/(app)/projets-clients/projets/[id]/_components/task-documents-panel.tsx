"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ExternalLink, File, Link2, Loader2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DocumentStatusBadge } from "@/lib/client-projects/badges";
import { DOCUMENT_TYPE_LABELS, type ClientProjectDocument, type DocumentType } from "@/lib/client-projects/types";
import {
  addProjectDocument,
  getDocumentSignedUrl,
  linkExistingDocumentToTask,
  removeTaskDocumentLink,
  uploadTaskDocument,
} from "@/lib/client-projects/actions";

function formatSize(bytes: number | null) {
  if (!bytes) return null;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function TaskDocumentsPanel({
  taskId,
  projectId,
  documents,
  unattachedProjectDocuments,
  onChanged,
}: {
  taskId: string;
  projectId: string;
  documents: ClientProjectDocument[];
  unattachedProjectDocuments: ClientProjectDocument[];
  onChanged: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [openUpload, setOpenUpload] = useState(false);
  const [openLink, setOpenLink] = useState(false);
  const [openExisting, setOpenExisting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function handleUpload(formData: FormData) {
    setUploadError(null);
    formData.set("taskId", taskId);
    formData.set("projectId", projectId);
    startTransition(async () => {
      const result = await uploadTaskDocument(formData);
      if (result?.error) {
        setUploadError(result.error);
        return;
      }
      toast.success("Document ajouté.");
      setOpenUpload(false);
      if (fileRef.current) fileRef.current.value = "";
      onChanged();
    });
  }

  function handleLink(formData: FormData) {
    formData.set("taskId", taskId);
    formData.set("projectId", projectId);
    startTransition(async () => {
      const result = await addProjectDocument(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Document ajouté.");
      setOpenLink(false);
      onChanged();
    });
  }

  function handleLinkExisting(documentId: string) {
    const fd = new FormData();
    fd.set("documentId", documentId);
    fd.set("taskId", taskId);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await linkExistingDocumentToTask(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Document lié à la tâche.");
      setOpenExisting(false);
      onChanged();
    });
  }

  function handleRemove(documentId: string) {
    const fd = new FormData();
    fd.set("documentId", documentId);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await removeTaskDocumentLink(fd);
      if (result?.error) toast.error(result.error);
      else onChanged();
    });
  }

  async function handleOpen(doc: ClientProjectDocument) {
    if (doc.external_url) {
      window.open(doc.external_url, "_blank", "noreferrer");
      return;
    }
    const result = await getDocumentSignedUrl(doc.id);
    if (result?.error || !result?.url) {
      toast.error(result?.error ?? "Impossible d'ouvrir ce document.");
      return;
    }
    window.open(result.url, "_blank", "noreferrer");
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-end gap-2">
        <Dialog open={openExisting} onOpenChange={setOpenExisting}>
          <DialogTrigger render={<Button variant="ghost" size="sm"><Link2 className="size-4" />Document existant</Button>} />
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Lier un document déjà présent dans le projet</DialogTitle>
            </DialogHeader>
            {unattachedProjectDocuments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun document de projet non rattaché à une tâche.</p>
            ) : (
              <div className="space-y-1.5">
                {unattachedProjectDocuments.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => handleLinkExisting(doc.id)}
                    disabled={isPending}
                    className="flex w-full items-center justify-between rounded-md border border-border px-3 py-2 text-left text-sm hover:bg-surface-subtle"
                  >
                    <span className="truncate">{doc.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{DOCUMENT_TYPE_LABELS[doc.document_type]}</span>
                  </button>
                ))}
              </div>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={openLink} onOpenChange={setOpenLink}>
          <DialogTrigger render={<Button variant="ghost" size="sm"><ExternalLink className="size-4" />Lien externe</Button>} />
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Ajouter un lien</DialogTitle>
            </DialogHeader>
            <form action={handleLink} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="td-link-name">Nom</Label>
                <Input id="td-link-name" name="name" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="td-link-type">Type</Label>
                <Select name="documentType" defaultValue="other">
                  <SelectTrigger id="td-link-type" className="w-full">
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
                <Label htmlFor="td-link-url">Lien</Label>
                <Input id="td-link-url" name="externalUrl" type="url" placeholder="https://..." required />
              </div>
              <Button type="submit" disabled={isPending} className="w-full">
                Ajouter
              </Button>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={openUpload} onOpenChange={setOpenUpload}>
          <DialogTrigger render={<Button size="sm"><Upload className="size-4" />Déposer un fichier</Button>} />
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Déposer un fichier</DialogTitle>
            </DialogHeader>
            <form action={handleUpload} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="td-up-name">Nom</Label>
                <Input id="td-up-name" name="name" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="td-up-type">Type</Label>
                <Select name="documentType" defaultValue="other">
                  <SelectTrigger id="td-up-type" className="w-full">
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
                <Label htmlFor="td-up-file">Fichier (25 Mo max)</Label>
                <input
                  ref={fileRef}
                  id="td-up-file"
                  name="file"
                  type="file"
                  required
                  className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-surface-subtle file:px-3 file:py-1.5 file:text-sm"
                />
              </div>
              {uploadError && <p className="text-sm text-destructive">{uploadError}</p>}
              <Button type="submit" disabled={isPending} className="w-full">
                {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                Déposer
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun document rattaché à cette tâche.</p>
      ) : (
        <ul className="space-y-2">
          {documents.map((doc) => (
            <li key={doc.id} className="flex items-center justify-between gap-3 rounded-md border border-border p-2.5 text-sm">
              <button type="button" onClick={() => handleOpen(doc)} className="flex min-w-0 flex-1 items-center gap-2 text-left hover:underline">
                <File className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{doc.name}</span>
              </button>
              <span className="shrink-0 text-xs text-muted-foreground">
                {DOCUMENT_TYPE_LABELS[doc.document_type]}
                {doc.size_bytes ? ` · ${formatSize(doc.size_bytes)}` : ""}
                {doc.author ? ` · ${doc.author.full_name || doc.author.email}` : ""}
              </span>
              <DocumentStatusBadge status={doc.status} />
              <button type="button" onClick={() => handleRemove(doc.id)} title="Retirer de la tâche" disabled={isPending}>
                <X className="size-3.5 text-muted-foreground hover:text-destructive" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
