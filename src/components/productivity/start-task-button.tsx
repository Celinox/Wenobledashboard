"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Play, ExternalLink } from "lucide-react";
import { startTaskFromSource, type ProductivitySourceType } from "@/lib/productivity/links";
import { startTimer } from "@/lib/productivity/timer-actions";

/**
 * Bouton "Commencer la tâche" (cf. section 14 du prompt) : crée l'entrée
 * Productivity personnelle liée à cette tâche projet si elle n'existe pas
 * encore, l'ouvre directement sinon — ne duplique jamais.
 */
export function StartTaskButton({
  sourceType,
  sourceId,
  title,
  dueDate,
  estimatedMinutes,
  initialProductivityTaskId,
  compact = false,
}: {
  sourceType: ProductivitySourceType;
  sourceId: string;
  title: string;
  dueDate?: string | null;
  estimatedMinutes?: number | null;
  initialProductivityTaskId: string | null;
  compact?: boolean;
}) {
  const [productivityTaskId, setProductivityTaskId] = useState(initialProductivityTaskId);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleStart() {
    const fd = new FormData();
    fd.set("sourceType", sourceType);
    fd.set("sourceId", sourceId);
    fd.set("title", title);
    if (dueDate) fd.set("dueDate", dueDate);
    if (estimatedMinutes != null) fd.set("estimatedMinutes", String(estimatedMinutes));
    startTransition(async () => {
      const result = await startTaskFromSource(fd);
      if ("error" in result && result.error) {
        toast.error(result.error);
        return;
      }
      setProductivityTaskId(result.taskId ?? null);
      toast.success(result.existing ? "Déjà dans Ma semaine — ouverture." : "Ajoutée à Ma semaine.");
    });
  }

  function handleLaunchTimer() {
    if (!productivityTaskId) return;
    const fd = new FormData();
    fd.set("taskId", productivityTaskId);
    startTransition(async () => {
      const result = await startTimer(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Timer lancé.");
        router.refresh();
      }
    });
  }

  if (productivityTaskId) {
    return (
      <div className="flex items-center gap-1">
        <Link href="/productivity" className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground">
          <ExternalLink className="size-3" /> {compact ? "" : "Ouvrir dans Productivity"}
        </Link>
        <button type="button" onClick={handleLaunchTimer} disabled={isPending} className="inline-flex items-center gap-1 rounded-full border border-accent-orange/40 px-2 py-0.5 text-xs text-accent-orange">
          <Play className="size-3" /> {compact ? "" : "Timer"}
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleStart}
      disabled={isPending}
      className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground hover:border-accent-orange hover:text-accent-orange"
    >
      <Play className="size-3" /> {compact ? "" : "Commencer la tâche"}
    </button>
  );
}
