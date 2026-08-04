"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pause, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { pauseTimer, resumeTimer, stopTimer } from "@/lib/productivity/timer-actions";
import type { ProductivityTimeEntry } from "@/lib/productivity/types";

function formatElapsed(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

// Le calcul repose sur `started_at` (autorité serveur), jamais sur un
// compteur local qui dériverait — cf. section 17/18 du prompt. Un tick
// client ne fait que rafraîchir l'affichage à partir de cette référence.
export function TimerBar({ entry }: { entry: ProductivityTimeEntry | null }) {
  const [elapsed, setElapsed] = useState(0);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  useEffect(() => {
    if (!entry || entry.status !== "active") {
      setElapsed(entry?.duration_seconds ?? 0);
      return;
    }
    function tick() {
      const startedMs = new Date(entry!.started_at).getTime();
      setElapsed(Math.max(0, Math.round((Date.now() - startedMs) / 1000)));
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [entry]);

  if (!entry) return null;

  function handlePause() {
    const fd = new FormData();
    fd.set("entryId", entry!.id);
    startTransition(async () => {
      const result = await pauseTimer(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function handleResume() {
    const fd = new FormData();
    fd.set("entryId", entry!.id);
    startTransition(async () => {
      const result = await resumeTimer(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function handleStop() {
    const fd = new FormData();
    fd.set("entryId", entry!.id);
    startTransition(async () => {
      const result = await stopTimer(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Session enregistrée.");
        router.refresh();
      }
    });
  }

  return (
    <div className="flex items-center gap-2 rounded-lg border border-accent-orange/40 bg-accent-orange/10 px-2.5 py-1 text-sm">
      <span className="font-mono font-medium text-accent-orange" role="timer" aria-live="polite">
        {formatElapsed(elapsed)}
      </span>
      <Link href="/productivity" className="max-w-32 truncate text-muted-foreground hover:text-foreground">
        {entry.task?.title ?? "Tâche"}
      </Link>
      {entry.status === "active" ? (
        <Button variant="ghost" size="icon-sm" onClick={handlePause} disabled={isPending} aria-label="Mettre en pause">
          <Pause className="size-3.5" />
        </Button>
      ) : (
        <Button variant="ghost" size="icon-sm" onClick={handleResume} disabled={isPending} aria-label="Reprendre">
          <Play className="size-3.5" />
        </Button>
      )}
      <Button variant="ghost" size="icon-sm" onClick={handleStop} disabled={isPending} aria-label="Arrêter">
        <Square className="size-3.5" />
      </Button>
    </div>
  );
}
