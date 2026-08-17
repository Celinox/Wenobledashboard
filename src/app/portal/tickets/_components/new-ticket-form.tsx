"use client";

import { useState, useTransition, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createTicket } from "@/lib/tickets/actions";
import { TICKET_TYPE_LABELS, TICKET_PRIORITY_CLIENT_LABELS, type TicketType, type TicketPriorityClient } from "@/lib/tickets/types";

const TYPES = Object.keys(TICKET_TYPE_LABELS) as TicketType[];
const PRIORITIES = Object.keys(TICKET_PRIORITY_CLIENT_LABELS) as TicketPriorityClient[];

export function NewTicketForm({ projects }: { projects: { id: string; name: string }[] }) {
  const [files, setFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function addFiles(list: FileList | null) {
    if (!list) return;
    setFiles((prev) => [...prev, ...Array.from(list)]);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    addFiles(e.dataTransfer.files);
  }

  function submit(formData: FormData) {
    files.forEach((f) => formData.append("files", f));
    startTransition(async () => {
      const result = await createTicket(formData);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`Ticket WEN-${String(result.number).padStart(6, "0")} — votre demande a bien été envoyée.`);
      router.push(`/portal/tickets/${result.ticketId}`);
    });
  }

  return (
    <form action={submit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="ticket-subject" className="text-sm font-medium text-foreground">Objet</label>
        <Input id="ticket-subject" name="subject" placeholder="Ex. Modifier la landing page" required disabled={isPending} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="ticket-type" className="text-sm font-medium text-foreground">Type de demande</label>
        <select id="ticket-type" name="type" className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm" disabled={isPending} defaultValue="demande">
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {TICKET_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      {projects.length > 1 && (
        <div className="space-y-1.5">
          <label htmlFor="ticket-project" className="text-sm font-medium text-foreground">Projet concerné</label>
          <select id="ticket-project" name="projectId" className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm" disabled={isPending}>
            <option value="">Aucun projet en particulier</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {projects.length === 1 && <input type="hidden" name="projectId" value={projects[0].id} />}

      <div className="space-y-1.5">
        <label htmlFor="ticket-description" className="text-sm font-medium text-foreground">Description</label>
        <Textarea id="ticket-description" name="description" placeholder="Expliquez votre demande le plus précisément possible…" rows={6} required disabled={isPending} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="ticket-priority" className="text-sm font-medium text-foreground">Priorité ressentie</label>
        <select id="ticket-priority" name="priorityClient" className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm" disabled={isPending} defaultValue="normale">
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {TICKET_PRIORITY_CLIENT_LABELS[p]}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">Indiquez-nous si cette demande bloque votre activité.</p>
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">Pièces jointes</label>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`rounded-lg border-2 border-dashed p-6 text-center text-sm transition-colors ${dragActive ? "border-accent-orange bg-accent-orange/5" : "border-border"}`}
        >
          <Upload className="mx-auto mb-2 size-5 text-muted-foreground" />
          <p className="text-muted-foreground">Glissez-déposez des fichiers ici, ou</p>
          <label className="mt-1 inline-block cursor-pointer text-accent-orange underline">
            parcourir
            <input type="file" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} disabled={isPending} />
          </label>
        </div>
        {files.length > 0 && (
          <ul className="space-y-1">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center justify-between rounded-lg border border-border px-3 py-1.5 text-sm">
                <span className="truncate text-foreground">{f.name}</span>
                <button
                  type="button"
                  onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={`Retirer le fichier ${f.name}`}
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? "Envoi…" : "Envoyer"}
      </Button>
    </form>
  );
}
