"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { postTicketMessage } from "@/lib/tickets/actions";

export function ReplyForm({ ticketId }: { ticketId: string }) {
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function submit(formData: FormData) {
    if (!body.trim()) {
      toast.error("Écris un message avant d'envoyer.");
      return;
    }
    formData.set("ticketId", ticketId);
    formData.set("body", body);
    files.forEach((f) => formData.append("files", f));
    startTransition(async () => {
      const result = await postTicketMessage(formData);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setBody("");
      setFiles([]);
      router.refresh();
    });
  }

  return (
    <form action={submit} className="space-y-2 rounded-lg border border-border p-3">
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Écrire un message…"
        aria-label="Répondre au ticket"
        rows={3}
        disabled={isPending}
      />
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <Paperclip className="size-3.5" /> Joindre un fichier
          <input type="file" multiple className="hidden" onChange={(e) => e.target.files && setFiles((prev) => [...prev, ...Array.from(e.target.files!)])} disabled={isPending} />
        </label>
        {files.map((f, i) => (
          <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-foreground">
            {f.name}
            <button type="button" onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))} aria-label={`Retirer le fichier ${f.name}`}>
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? "Envoi…" : "Envoyer"}
        </Button>
      </div>
    </form>
  );
}
