"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { createTask } from "@/lib/productivity/actions";

export function AddTaskToDay({ boardId, plannedDate }: { boardId: string; plannedDate: string | null }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function submit() {
    const trimmed = title.trim();
    if (!trimmed) {
      setOpen(false);
      return;
    }
    const fd = new FormData();
    fd.set("boardId", boardId);
    fd.set("title", trimmed);
    if (plannedDate) fd.set("plannedDate", plannedDate);
    startTransition(async () => {
      const result = await createTask(fd);
      if (result?.error) toast.error(result.error);
      else {
        setTitle("");
        setOpen(false);
        router.refresh();
      }
    });
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-1 rounded-lg border border-dashed border-border px-2 py-1.5 text-xs text-muted-foreground hover:border-accent-orange hover:text-accent-orange">
        <Plus className="size-3" /> Ajouter une tâche
      </button>
    );
  }

  return (
    <input
      autoFocus
      value={title}
      disabled={isPending}
      onChange={(e) => setTitle(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") submit();
        if (e.key === "Escape") {
          setTitle("");
          setOpen(false);
        }
      }}
      onBlur={submit}
      placeholder="Titre de la tâche…"
      className="w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-xs"
    />
  );
}
