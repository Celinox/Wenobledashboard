"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { createQuickTask } from "@/lib/productivity/actions";

export function QuickAddTask({ boardId }: { boardId: string }) {
  const [title, setTitle] = useState("");
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  function submit() {
    const trimmed = title.trim();
    if (!trimmed) return;
    const fd = new FormData();
    fd.set("boardId", boardId);
    fd.set("title", trimmed);
    setTitle("");
    startTransition(async () => {
      const result = await createQuickTask(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
      inputRef.current?.focus();
    });
  }

  return (
    <div className="relative">
      <Plus className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
        placeholder="Ajouter une tâche et appuyer sur Entrée…"
        disabled={isPending}
        className="pl-9"
      />
    </div>
  );
}
