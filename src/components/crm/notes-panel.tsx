"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pin, PinOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { EntityType, Note } from "@/lib/crm/types";
import { createNote, deleteNote, togglePinNote } from "@/lib/crm/server-actions/notes";

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function NotesPanel({
  entityType,
  entityId,
  notes,
  onChanged,
}: {
  entityType: EntityType;
  entityId: string;
  notes: Note[];
  onChanged?: () => void;
}) {
  const [content, setContent] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleCreate() {
    if (!content.trim()) return;
    const fd = new FormData();
    fd.set("entityType", entityType);
    fd.set("entityId", entityId);
    fd.set("content", content.trim());

    startTransition(async () => {
      const result = await createNote(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setContent("");
      router.refresh();
      onChanged?.();
    });
  }

  function handleTogglePin(note: Note) {
    const fd = new FormData();
    fd.set("id", note.id);
    fd.set("pinned", String(note.pinned));
    startTransition(async () => {
      await togglePinNote(fd);
      router.refresh();
      onChanged?.();
    });
  }

  function handleDelete(id: string) {
    const fd = new FormData();
    fd.set("id", id);
    startTransition(async () => {
      await deleteNote(fd);
      router.refresh();
      onChanged?.();
    });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Textarea
          placeholder="Ajouter une note interne..."
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={2}
        />
        <Button size="sm" onClick={handleCreate} disabled={isPending || !content.trim()}>
          Ajouter la note
        </Button>
      </div>

      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune note pour l'instant.</p>
      ) : (
        <ul className="space-y-2">
          {notes.map((note) => (
            <li
              key={note.id}
              className={`rounded-md border p-3 text-sm ${
                note.pinned ? "border-accent-orange/40 bg-accent-orange/5" : "border-border"
              }`}
            >
              <p className="whitespace-pre-wrap">{note.content}</p>
              <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {note.author?.full_name || note.author?.email} · {formatDate(note.created_at)}
                </span>
                <span className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6"
                    onClick={() => handleTogglePin(note)}
                    title={note.pinned ? "Désépingler" : "Épingler"}
                  >
                    {note.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6"
                    onClick={() => handleDelete(note.id)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
