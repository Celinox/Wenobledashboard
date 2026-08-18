"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pin, PinOff, ExternalLink, Archive, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/crm/empty-state";
import { FileText } from "lucide-react";
import { DocumentStatusBadge } from "@/lib/client-projects/badges";
import { DOCUMENT_TYPE_LABELS, type ClientProjectDocument } from "@/lib/client-projects/types";
import { togglePinDocument, archiveDocument, getDocumentSignedUrl } from "@/lib/client-projects/actions";
import { AddDocumentDialog } from "./add-document-dialog";

export function DocumentsTab({ projectId, documents }: { projectId: string; documents: ClientProjectDocument[] }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const pinned = documents.filter((d) => d.is_pinned);
  const rest = documents.filter((d) => !d.is_pinned);

  function togglePin(doc: ClientProjectDocument) {
    const formData = new FormData();
    formData.set("id", doc.id);
    formData.set("projectId", projectId);
    formData.set("pinned", String(!doc.is_pinned));
    startTransition(async () => {
      const result = await togglePinDocument(formData);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  async function handleDownload(doc: ClientProjectDocument) {
    const result = await getDocumentSignedUrl(doc.id);
    if (result?.error || !result?.url) {
      toast.error(result?.error ?? "Impossible de générer le lien de téléchargement.");
      return;
    }
    window.open(result.url, "_blank", "noreferrer");
  }

  function handleArchive(doc: ClientProjectDocument) {
    const formData = new FormData();
    formData.set("id", doc.id);
    formData.set("projectId", projectId);
    startTransition(async () => {
      const result = await archiveDocument(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Document archivé.");
        router.refresh();
      }
    });
  }

  function DocRow({ doc }: { doc: ClientProjectDocument }) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{doc.name}</p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{DOCUMENT_TYPE_LABELS[doc.document_type]}</span>
            <DocumentStatusBadge status={doc.status} />
            {doc.author && <span>· {doc.author.full_name || doc.author.email}</span>}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {doc.external_url && (
            <Button variant="ghost" size="icon-sm" render={<a href={doc.external_url} target="_blank" rel="noreferrer" />}>
              <ExternalLink className="size-4" />
            </Button>
          )}
          {doc.file_reference && (
            <Button variant="ghost" size="icon-sm" aria-label={`Télécharger ${doc.name}`} onClick={() => handleDownload(doc)}>
              <Download className="size-4" />
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" onClick={() => togglePin(doc)} disabled={isPending}>
            {doc.is_pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => handleArchive(doc)} disabled={isPending}>
            <Archive className="size-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <AddDocumentDialog projectId={projectId} />
      </div>

      {documents.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Aucun document important"
          description="Ajoute le devis, le contrat ou le brief client pour les retrouver rapidement ici."
        />
      ) : (
        <div className="space-y-6">
          {pinned.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-sm font-medium text-foreground">Documents importants</h2>
              <div className="space-y-2">
                {pinned.map((doc) => (
                  <DocRow key={doc.id} doc={doc} />
                ))}
              </div>
            </div>
          )}
          <div className="space-y-2">
            {pinned.length > 0 && <h2 className="text-sm font-medium text-foreground">Autres documents</h2>}
            <div className="space-y-2">
              {rest.map((doc) => (
                <DocRow key={doc.id} doc={doc} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
