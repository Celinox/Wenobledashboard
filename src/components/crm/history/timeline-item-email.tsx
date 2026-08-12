"use client";

import { useState } from "react";
import { Mail, ArrowDownLeft, ArrowUpRight, Paperclip, Reply } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { CommunicationEmail } from "@/lib/crm/types";
import { formatDateTime } from "../activity-feed";
import { AssociateDealControl } from "./associate-deal-control";
import { EmailComposeDialog } from "./email-compose-dialog";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function EmailMessage({ email }: { email: CommunicationEmail }) {
  const isInbound = email.direction === "inbound";
  return (
    <div
      className={`rounded-md border p-3 text-sm ${
        isInbound ? "border-border" : "border-accent-purple/30 bg-accent-purple/5"
      }`}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {isInbound ? (
            <ArrowDownLeft className="size-3.5 text-muted-foreground" />
          ) : (
            <ArrowUpRight className="size-3.5 text-muted-foreground" />
          )}
          <span className="font-medium">{email.from_name || email.from_address}</span>
          <span className="text-xs text-muted-foreground">
            {isInbound ? "reçu" : "envoyé"}
          </span>
        </div>
        <span className="text-xs text-muted-foreground">
          {formatDateTime(email.sent_at)}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        à {email.to_addresses.join(", ")}
        {email.cc_addresses.length > 0 && ` · cc : ${email.cc_addresses.join(", ")}`}
      </p>
      <p className="mt-2 whitespace-pre-wrap">{email.body || email.preview}</p>
      {email.has_attachments && email.attachments.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {email.attachments.map((a) => (
            <span
              key={a.name}
              className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground"
            >
              <Paperclip className="size-3" />
              {a.name} · {formatSize(a.size)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function TimelineItemEmail({
  thread,
  deals,
  onAssociated,
}: {
  thread: CommunicationEmail[];
  deals: { id: string; name: string }[];
  onAssociated?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [showReply, setShowReply] = useState(false);
  const latest = thread[thread.length - 1];
  const isInbound = latest.direction === "inbound";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-start gap-2.5 rounded-md border border-border px-3 py-2.5 text-left text-sm hover:bg-surface-subtle/60"
      >
        <Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium">
              {latest.from_name || latest.from_address}
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {formatDateTime(latest.sent_at)}
            </span>
          </div>
          <p className="truncate">{latest.subject}</p>
          <p className="truncate text-xs text-muted-foreground">
            {latest.preview || latest.body}
          </p>
          <div className="mt-1 flex items-center gap-1.5">
            <Badge variant="secondary" className="text-[10px]">
              {isInbound ? "Reçu" : "Envoyé"}
            </Badge>
            {thread.length > 1 && (
              <Badge variant="secondary" className="text-[10px]">
                {thread.length} messages
              </Badge>
            )}
            {latest.has_attachments && <Paperclip className="size-3 text-muted-foreground" />}
          </div>
        </div>
      </button>

      {/* Sheet imbriqué dans une fiche Prospect/Affaire déjà ouverte (même
          Sheet parent) — non-modal pour éviter le blocage de page constaté
          avec deux Sheet modaux empilés (cf. timeline-item-meeting.tsx). */}
      <Sheet open={open} onOpenChange={setOpen} modal={false}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>{latest.subject}</SheetTitle>
          </SheetHeader>
          <div className="space-y-3 px-4 pb-6">
            <AssociateDealControl
              kind="email"
              id={latest.id}
              deals={deals}
              currentDealId={latest.deal_id}
              associationStatus={latest.deal_association_status}
              onAssociated={onAssociated}
            />
            <div className="space-y-2">
              {thread.map((email) => (
                <EmailMessage key={email.id} email={email} />
              ))}
            </div>
            {latest.prospect_id && (
              <Button type="button" variant="outline" size="sm" onClick={() => setShowReply(true)}>
                <Reply className="size-3.5" /> Répondre
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {latest.prospect_id && (
        <EmailComposeDialog
          open={showReply}
          onOpenChange={setShowReply}
          prospectId={latest.prospect_id}
          dealId={latest.deal_id}
          defaultTo={[isInbound ? latest.from_address : latest.to_addresses[0]].filter(Boolean)}
          replyThreadId={latest.thread_id ?? latest.id}
          onSent={onAssociated}
        />
      )}
    </>
  );
}
