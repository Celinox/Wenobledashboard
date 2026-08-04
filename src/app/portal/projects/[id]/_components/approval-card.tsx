"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Approval, PortalMemberRole } from "@/lib/portal/types";
import { APPROVAL_STATUS_LABELS } from "@/lib/portal/types";
import { respondToApproval } from "@/lib/portal/portal-actions";

export function ApprovalCard({ approval, projectId, memberRole }: { approval: Approval; projectId: string; memberRole: PortalMemberRole }) {
  const [comment, setComment] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [isPending, startTransition] = useTransition();
  const canRespond = memberRole !== "observer" && memberRole !== "contributor";
  const pending = approval.status === "sent" || approval.status === "viewed";

  function respond(decision: "approved" | "changes_requested") {
    const fd = new FormData();
    fd.set("approvalId", approval.id);
    fd.set("projectId", projectId);
    fd.set("decision", decision);
    fd.set("comment", comment);
    startTransition(async () => {
      const result = await respondToApproval(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success(decision === "approved" ? "Validé." : "Modifications demandées.");
        setShowForm(false);
      }
    });
  }

  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-foreground">{approval.title}</p>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{APPROVAL_STATUS_LABELS[approval.status]}</span>
      </div>
      {approval.description && <p className="mt-1 text-sm text-muted-foreground">{approval.description}</p>}
      {approval.due_date && <p className="mt-1 text-xs text-muted-foreground">Échéance : {new Date(approval.due_date).toLocaleDateString("fr-FR")}</p>}

      {pending && canRespond && (
        <div className="mt-2">
          {!showForm ? (
            <div className="flex gap-2">
              <Button size="sm" onClick={() => respond("approved")} disabled={isPending}>
                Approuver
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShowForm(true)} disabled={isPending}>
                Demander des modifications
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <Textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Précise ce qui doit être ajusté…"
                rows={2}
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={() => respond("changes_requested")} disabled={isPending}>
                  Envoyer
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowForm(false)}>
                  Annuler
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
