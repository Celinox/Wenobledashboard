"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createCategory } from "@/lib/productivity/actions";

export function CreateCategoryInline() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function submit() {
    const trimmed = name.trim();
    if (!trimmed) return;
    const fd = new FormData();
    fd.set("name", trimmed);
    startTransition(async () => {
      const result = await createCategory(fd);
      if (result?.error) toast.error(result.error);
      else {
        setName("");
        setOpen(false);
        router.refresh();
      }
    });
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs text-muted-foreground underline">
        + Nouvelle catégorie
      </button>
    );
  }

  return (
    <div className="flex gap-2">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
        placeholder="Nom de la catégorie"
        className="h-8 flex-1 rounded-lg border border-input bg-transparent px-2 text-sm"
        autoFocus
      />
      <button type="button" onClick={submit} disabled={isPending} className="rounded-lg border border-border px-2 text-sm">
        Ajouter
      </button>
    </div>
  );
}
