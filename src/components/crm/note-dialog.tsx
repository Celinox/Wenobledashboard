"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { Note } from "@/lib/crm/types";
import { updateNote, deleteNote } from "@/lib/crm/server-actions/notes";
import { getNotePreviewText } from "@/lib/crm/rich-text";
import { RichTextNoteEditor } from "./rich-text-note-editor";
import { RichTextNoteViewer } from "./rich-text-note-viewer";

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

// Grande pop-up de lecture/édition d'une note (§16/§17) : le petit encart
// inline dans NotesPanel n'affiche qu'un aperçu tronqué, cette modale montre
// le contenu complet avec mise en forme riche (RichTextNoteViewer/Editor —
// même moteur Lexical que la création, jamais de balise/JSON visible quel
// que soit le format d'origine de la note).
export function NoteDialog({
  note,
  open,
  onOpenChange,
  onChanged,
}: {
  note: Note | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  useEffect(() => {
    setEditing(false);
    setDirty(false);
  }, [note?.id]);

  if (!note) return null;

  function handleOpenChange(next: boolean) {
    // window.confirm() natif remplacé par AlertDialog — seule confirmation
    // du projet hors design system (incohérence corrigée, cf. audit).
    if (!next && dirty) {
      setDiscardConfirmOpen(true);
      return;
    }
    if (!next) setEditing(false);
    onOpenChange(next);
  }

  function confirmDiscard() {
    setDiscardConfirmOpen(false);
    setEditing(false);
    setDirty(false);
    onOpenChange(false);
  }

  function startEditing() {
    setContent(note!.content);
    setDirty(false);
    setEditorKey((k) => k + 1);
    setEditing(true);
  }

  function cancelEditing() {
    setDirty(false);
    setEditing(false);
  }

  async function handleSave() {
    if (getNotePreviewText(content).trim().length === 0) {
      toast.error("Le contenu de la note est requis.");
      return;
    }
    setSaving(true);
    const fd = new FormData();
    fd.set("id", note!.id);
    fd.set("content", content);
    const result = await updateNote(fd);
    setSaving(false);
    if (result?.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Note enregistrée.");
    setDirty(false);
    setEditing(false);
    router.refresh();
    onChanged?.();
  }

  async function confirmDelete() {
    setDeleteConfirmOpen(false);
    const fd = new FormData();
    fd.set("id", note!.id);
    await deleteNote(fd);
    toast.success("Note supprimée.");
    onOpenChange(false);
    router.refresh();
    onChanged?.();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="md" className="flex max-h-[85vh] flex-col">
        <DialogHeader>
          <DialogTitle>Note</DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-3 overflow-y-auto pr-1">
          <p className="text-xs text-muted-foreground">
            {note.author?.full_name || note.author?.email || "—"} · Créée le{" "}
            {formatDateTime(note.created_at)}
            {note.updated_at !== note.created_at && (
              <> · Modifiée le {formatDateTime(note.updated_at)}</>
            )}
          </p>

          {editing ? (
            <RichTextNoteEditor
              key={editorKey}
              initialContent={note.content}
              onChange={(json) => {
                setContent(json);
                setDirty(true);
              }}
              autoFocus
              minHeightClassName="min-h-[240px]"
            />
          ) : (
            <RichTextNoteViewer content={note.content} />
          )}
        </div>

        <DialogFooter className="justify-between">
          <Button variant="ghost" className="text-destructive" onClick={() => setDeleteConfirmOpen(true)}>
            Supprimer
          </Button>
          <div className="flex gap-2">
            {editing ? (
              <>
                <Button variant="outline" onClick={cancelEditing} disabled={saving}>
                  Annuler
                </Button>
                <Button onClick={handleSave} disabled={saving}>
                  {saving ? "Enregistrement..." : "Enregistrer"}
                </Button>
              </>
            ) : (
              <Button onClick={startEditing}>Modifier</Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette note ?</AlertDialogTitle>
            <AlertDialogDescription>Cette action est définitive et ne peut pas être annulée.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Supprimer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={discardConfirmOpen} onOpenChange={setDiscardConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Fermer sans enregistrer ?</AlertDialogTitle>
            <AlertDialogDescription>Les modifications non enregistrées seront perdues.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDiscard}>Fermer sans enregistrer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
