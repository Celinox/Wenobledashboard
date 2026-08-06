"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AtSign, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { Comment, EntityType } from "@/lib/crm/types";
import type { ProfileRow } from "@/lib/crm/queries";
import { createComment, deleteComment } from "@/lib/crm/server-actions/comments";

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function renderContent(content: string, profiles: ProfileRow[]) {
  const names = profiles
    .map((p) => p.full_name)
    .filter((n): n is string => !!n)
    .sort((a, b) => b.length - a.length);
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

export function CommentsPanel({
  entityType,
  entityId,
  comments,
  profiles,
  onChanged,
  showList = true,
}: {
  entityType: EntityType;
  entityId: string;
  comments: Comment[];
  profiles: ProfileRow[];
  onChanged?: () => void;
  // Quand la liste des commentaires est déjà affichée ailleurs (timeline
  // unifiée de la fiche Affaire), ce panneau ne sert plus que de composeur.
  showList?: boolean;
}) {
  const [content, setContent] = useState("");
  const [mentionedIds, setMentionedIds] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function addMention(profile: ProfileRow) {
    const name = profile.full_name || profile.email || "utilisateur";
    setContent((prev) => `${prev}${prev.endsWith(" ") || prev === "" ? "" : " "}@${name} `);
    setMentionedIds((prev) => (prev.includes(profile.id) ? prev : [...prev, profile.id]));
  }

  function handleSubmit() {
    if (!content.trim()) return;
    const fd = new FormData();
    fd.set("entityType", entityType);
    fd.set("entityId", entityId);
    fd.set("content", content.trim());
    fd.set("mentionedUserIds", mentionedIds.join(","));

    startTransition(async () => {
      const result = await createComment(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setContent("");
      setMentionedIds([]);
      router.refresh();
      onChanged?.();
    });
  }

  function handleDelete(id: string) {
    const fd = new FormData();
    fd.set("id", id);
    startTransition(async () => {
      await deleteComment(fd);
      router.refresh();
      onChanged?.();
    });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2">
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

      {!showList ? null : comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun commentaire pour l'instant.</p>
      ) : (
        <ul className="space-y-3">
          {comments.map((comment) => {
            const authorName = comment.author?.full_name || comment.author?.email || "?";
            return (
              <li key={comment.id} className="flex items-start gap-2.5">
                <Avatar className="size-7 shrink-0">
                  <AvatarFallback className="bg-accent-purple text-[10px] text-white">
                    {initials(authorName)}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 rounded-md border border-border p-2.5 text-sm">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-medium">{authorName}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {formatDate(comment.created_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDelete(comment.id)}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap">{renderContent(comment.content, profiles)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
