"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { PortalComment, PortalTask } from "@/lib/portal/portal-queries";
import { getTaskCommentsForPortal, postPortalComment } from "@/lib/portal/portal-actions";

export function TaskCard({ task, projectId, readOnly }: { task: PortalTask; projectId: string; readOnly: boolean }) {
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<PortalComment[] | null>(null);
  const [content, setContent] = useState("");
  const [isPending, startTransition] = useTransition();

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && comments === null) {
      startTransition(async () => {
        const result = await getTaskCommentsForPortal(projectId, task.id);
        setComments(result);
      });
    }
  }

  function submitComment() {
    if (!content.trim()) return;
    const fd = new FormData();
    fd.set("taskId", task.id);
    fd.set("projectId", projectId);
    fd.set("content", content);
    startTransition(async () => {
      const result = await postPortalComment(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setContent("");
      const refreshed = await getTaskCommentsForPortal(projectId, task.id);
      setComments(refreshed);
    });
  }

  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-foreground">{task.title}</p>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{task.status_label}</span>
      </div>
      {task.description && <p className="mt-1 text-sm text-muted-foreground">{task.description}</p>}
      {task.due_date && <p className="mt-1 text-xs text-muted-foreground">Deadline : {new Date(task.due_date).toLocaleDateString("fr-FR")}</p>}
      {task.action_needed && (
        <p className="mt-1 rounded bg-accent-orange/10 px-2 py-1 text-xs font-medium text-accent-orange">Action attendue : {task.action_needed}</p>
      )}

      <button type="button" onClick={toggle} className="mt-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <MessageSquare className="size-3.5" />
        {open ? "Masquer les commentaires" : "Commentaires"}
      </button>

      {open && (
        <div className="mt-2 space-y-2 border-t border-border pt-2">
          {comments === null ? (
            <p className="text-xs text-muted-foreground">Chargement…</p>
          ) : comments.length === 0 ? (
            <p className="text-xs text-muted-foreground">Aucun commentaire pour l&apos;instant.</p>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="text-sm">
                <p className="text-xs font-medium text-foreground">
                  {c.author_name} <span className="font-normal text-muted-foreground">· {new Date(c.created_at).toLocaleDateString("fr-FR")}</span>
                </p>
                <p className="text-muted-foreground">{c.content}</p>
              </div>
            ))
          )}
          {!readOnly && (
            <div className="flex gap-2">
              <Textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="Ton message…" rows={2} className="flex-1" />
              <Button size="sm" onClick={submitComment} disabled={isPending || !content.trim()}>
                Envoyer
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
