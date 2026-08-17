"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Paperclip } from "lucide-react";
import { downloadTicketAttachmentUrl } from "@/lib/tickets/actions";

// Partagé portail/interne — génère une URL signée à la demande (60s, cf.
// migration 0052) plutôt que de stocker/afficher un lien permanent.
export function AttachmentDownloadButton({ attachmentId, fileName }: { attachmentId: string; fileName: string }) {
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      const result = await downloadTicketAttachmentUrl(attachmentId);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      window.open(result.url, "_blank", "noopener,noreferrer");
    });
  }

  return (
    <button type="button" onClick={handleClick} disabled={isPending} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs text-foreground hover:bg-surface-subtle">
      <Paperclip className="size-3.5" /> {fileName}
    </button>
  );
}
