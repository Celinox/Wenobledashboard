"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { postTicketMessage } from "@/lib/tickets/actions";
import type { MessageType } from "@/lib/tickets/types";

// Deux zones de saisie visuellement très distinctes (jamais un seul champ
// avec un simple toggle ambigu, cf. §16 du brief) — impossible d'envoyer
// une note interne par erreur en pensant répondre au client.
export function InternalReplyForm({ ticketId }: { ticketId: string }) {
  const [mode, setMode] = useState<MessageType>("client_reply");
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
    formData.set("messageType", mode);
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
    <form action={submit} className={`space-y-2 rounded-lg border p-3 ${mode === "internal_note" ? "border-warning/50 bg-warning/5" : "border-border"}`}>
      <div className="flex gap-1 rounded-lg border border-border p-0.5 text-sm">
        <button type="button" onClick={() => setMode("client_reply")} className={`flex-1 rounded-md py-1.5 ${mode === "client_reply" ? "bg-accent-orange/10 font-medium text-accent-orange" : "text-muted-foreground"}`}>
          Répondre au client
        </button>
        <button type="button" onClick={() => setMode("internal_note")} className={`flex-1 rounded-md py-1.5 ${mode === "internal_note" ? "bg-warning/15 font-medium text-warning" : "text-muted-foreground"}`}>
          Note interne
        </button>
      </div>
      {mode === "internal_note" && <p className="text-xs font-semibold uppercase tracking-wide text-warning">INTERNE — invisible pour le client</p>}

      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={mode === "internal_note" ? "Note visible uniquement par Wenoble…" : "Écrire une réponse visible par le client…"}
        aria-label={mode === "internal_note" ? "Note interne" : "Répondre au client"}
        rows={4}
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
        <Button type="submit" size="sm" disabled={isPending} variant={mode === "internal_note" ? "outline" : "default"}>
          {isPending ? "Envoi…" : mode === "internal_note" ? "Ajouter la note" : "Envoyer au client"}
        </Button>
      </div>
    </form>
  );
}
