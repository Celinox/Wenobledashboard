"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AtSign, CornerUpLeft, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ProfileRow } from "@/lib/crm/queries";
import type { ClientProjectTaskComment } from "@/lib/client-projects/types";
import { addTaskComment, deleteTaskComment, updateTaskComment } from "@/lib/client-projects/actions";

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso)
  );
}

function renderContent(content: string, profiles: ProfileRow[]) {
  const names = profiles.map((p) => p.full_name).filter((n): n is string => !!n).sort((a, b) => b.length - a.length);
  if (names.length === 0) return content;
  const pattern = new RegExp(`@(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  const parts = content.split(pattern);
  return parts.map((part, i) =>
    names.includes(part) ? (
      <span key={i} className="font-medium text-accent-purple">
        @{part}
      </span>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

export function TaskCommentsPanel({
  taskId,
  projectId,
  comments,
  profiles,
  currentUserId,
  onChanged,
}: {
  taskId: string;
  projectId: string;
  comments: ClientProjectTaskComment[];
  profiles: ProfileRow[];
  currentUserId: string | null;
  onChanged: () => void;
}) {
  const [content, setContent] = useState("");
  const [mentionedIds, setMentionedIds] = useState<string[]>([]);
  const [replyTo, setReplyTo] = useState<ClientProjectTaskComment | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [isPending, startTransition] = useTransition();

  function addMention(profile: ProfileRow) {
    const name = profile.full_name || profile.email || "utilisateur";
    setContent((prev) => `${prev}${prev.endsWith(" ") || prev === "" ? "" : " "}@${name} `);
    setMentionedIds((prev) => (prev.includes(profile.id) ? prev : [...prev, profile.id]));
  }

  function handleSubmit() {
    if (!content.trim()) return;
    const fd = new FormData();
    fd.set("taskId", taskId);
    fd.set("projectId", projectId);
    fd.set("content", content.trim());
    fd.set("mentionedUserIds", mentionedIds.join(","));
    if (replyTo) fd.set("parentCommentId", replyTo.id);

    startTransition(async () => {
      const result = await addTaskComment(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setContent("");
      setMentionedIds([]);
      setReplyTo(null);
      onChanged();
    });
  }

  function handleUpdate(id: string) {
    if (!editContent.trim()) return;
    const fd = new FormData();
    fd.set("id", id);
    fd.set("projectId", projectId);
    fd.set("content", editContent.trim());
    startTransition(async () => {
      const result = await updateTaskComment(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setEditingId(null);
      onChanged();
    });
  }

  function handleDelete(id: string) {
    const fd = new FormData();
    fd.set("id", id);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await deleteTaskComment(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      onChanged();
    });
  }

  const byId = new Map(comments.map((c) => [c.id, c]));

  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-md border border-border p-3">
        {replyTo && (
          <div className="flex items-center justify-between rounded-md bg-surface-subtle px-2 py-1 text-xs text-muted-foreground">
            <span>
              En réponse à {replyTo.author?.full_name || replyTo.author?.email || "?"} : « {replyTo.content.slice(0, 60)}
              {replyTo.content.length > 60 ? "…" : ""} »
            </span>
            <button type="button" onClick={() => setReplyTo(null)}>
              <X className="size-3.5" />
            </button>
          </div>
        )}
        <Textarea
          placeholder="Écrire un commentaire... (@ pour mentionner)"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={2}
        />
        <div className="flex items-center justify-between">
          <Popover>
            <PopoverTrigger
              render={
                <Button variant="ghost" size="sm">
                  <AtSign className="size-4" />
                  Mentionner
                </Button>
              }
            />
            <PopoverContent className="w-56 p-1" align="start">
              {profiles.map((profile) => (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => addMention(profile)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
                >
                  {profile.full_name || profile.email}
                </button>
              ))}
            </PopoverContent>
          </Popover>
          <Button size="sm" onClick={handleSubmit} disabled={isPending || !content.trim()}>
            Publier
          </Button>
        </div>
      </div>

      {comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun commentaire pour l&apos;instant.</p>
      ) : (
        <ul className="space-y-3">
          {comments.map((comment) => {
            const authorName = comment.author?.full_name || comment.author?.email || "?";
            const parent = comment.parent_comment_id ? byId.get(comment.parent_comment_id) : null;
            const isAuthor = currentUserId === comment.user_id;
            const isEditing = editingId === comment.id;

            // Le commentaire reste dans la liste (jamais filtré côté requête)
            // pour que ses réponses gardent leur contexte — seul son rendu
            // devient un placeholder, sans actions possibles (cf. P9 solidification).
            if (comment.deleted_at) {
              return (
                <li key={comment.id} className="flex items-start gap-2.5 opacity-60">
                  <Avatar className="size-7 shrink-0">
                    <AvatarFallback className="bg-muted text-[10px]">·</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 rounded-md border border-dashed border-border p-2.5 text-sm italic text-muted-foreground">
                    Message supprimé
                  </div>
                </li>
              );
            }

            return (
              <li key={comment.id} className="flex items-start gap-2.5">
                <Avatar className="size-7 shrink-0">
                  <AvatarFallback className="bg-accent-purple text-[10px] text-white">{initials(authorName)}</AvatarFallback>
                </Avatar>
                <div className="flex-1 rounded-md border border-border p-2.5 text-sm">
                  {parent && (
                    <p className="mb-1 truncate rounded bg-surface-subtle px-2 py-1 text-xs text-muted-foreground">
                      ↳ {parent.deleted_at ? "Message supprimé" : `${parent.author?.full_name || parent.author?.email || "?"} : ${parent.content.slice(0, 60)}`}
                    </p>
                  )}
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-medium">{authorName}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {formatDate(comment.created_at)}
                        {comment.updated_at !== comment.created_at && " · modifié"}
                      </span>
                      <button type="button" onClick={() => setReplyTo(comment)} title="Répondre">
                        <CornerUpLeft className="size-3.5 text-muted-foreground hover:text-foreground" />
                      </button>
                      {isAuthor && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(comment.id);
                              setEditContent(comment.content);
                            }}
                            title="Modifier"
                          >
                            <Pencil className="size-3.5 text-muted-foreground hover:text-foreground" />
                          </button>
                          <button type="button" onClick={() => handleDelete(comment.id)} title="Supprimer">
                            <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {isEditing ? (
                    <div className="space-y-1.5">
                      <Textarea value={editContent} onChange={(e) => setEditContent(e.target.value)} rows={2} />
                      <div className="flex justify-end gap-1.5">
                        <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                          Annuler
                        </Button>
                        <Button size="sm" onClick={() => handleUpdate(comment.id)} disabled={isPending}>
                          Enregistrer
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">{renderContent(comment.content, profiles)}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
