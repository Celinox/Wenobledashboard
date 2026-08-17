"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Maximize2, Pin, PinOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { EntityType, Note } from "@/lib/crm/types";
import { createNote, deleteNote, togglePinNote } from "@/lib/crm/server-actions/notes";
import { getNotePreviewText } from "@/lib/crm/rich-text";
import { NoteDialog } from "./note-dialog";
import { RichTextNoteEditor } from "./rich-text-note-editor";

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
  showList = true,
}: {
  entityType: EntityType;
  entityId: string;
  notes: Note[];
  onChanged?: () => void;
  // Quand la liste des notes est déjà affichée ailleurs (timeline unifiée
  // de la fiche Affaire), ce panneau ne sert plus que de composeur.
  showList?: boolean;
}) {
  const [content, setContent] = useState("");
  const [isPending, startTransition] = useTransition();
  const [openNote, setOpenNote] = useState<Note | null>(null);
  const router = useRouter();

  const [editorKey, setEditorKey] = useState(0);
  const isEmpty = getNotePreviewText(content).trim().length === 0;

  function handleCreate() {
    if (isEmpty) return;
    const fd = new FormData();
    fd.set("entityType", entityType);
    fd.set("entityId", entityId);
    fd.set("content", content);

    startTransition(async () => {
      const result = await createNote(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setContent("");
      setEditorKey((k) => k + 1); // force un éditeur Lexical vierge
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
        <RichTextNoteEditor
          key={editorKey}
          initialContent=""
          onChange={setContent}
          placeholder="Ajouter une note interne..."
          minHeightClassName="min-h-[70px]"
        />
        <Button size="sm" onClick={handleCreate} disabled={isPending || isEmpty}>
          Ajouter la note
        </Button>
      </div>

      {!showList ? null : notes.length === 0 ? (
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
              <button
                type="button"
                onClick={() => setOpenNote(note)}
                className="block w-full text-left"
                title="Ouvrir la note"
              >
                <p className="line-clamp-3 whitespace-pre-wrap">{getNotePreviewText(note.content)}</p>
              </button>
              <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {note.author?.full_name || note.author?.email} · {formatDate(note.created_at)}
                </span>
                <span className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6"
                    onClick={() => setOpenNote(note)}
                    title="Agrandir"
                  >
                    <Maximize2 className="size-3.5" />
                  </Button>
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
                    aria-label="Supprimer la note"
                    title="Supprimer"
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      <NoteDialog
        note={openNote}
        open={openNote !== null}
        onOpenChange={(open) => !open && setOpenNote(null)}
        onChanged={onChanged}
      />
    </div>
  );
}
