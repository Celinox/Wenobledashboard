"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EmailDomain, EmailSender } from "@/lib/email/types";
import { addEmailSender, removeEmailSender } from "@/lib/email/actions";

// Distinct du domaine — une boîte d'envoi (ex. commercial@entreprise.com)
// n'existe qu'une fois le domaine réellement vérifié.
export function EmailSendersList({ domain, senders }: { domain: EmailDomain; senders: EmailSender[] }) {
  const [localPart, setLocalPart] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function add() {
    const trimmed = localPart.trim();
    if (!trimmed) return;
    const fd = new FormData();
    fd.set("domainId", domain.id);
    fd.set("localPart", trimmed);
    fd.set("displayName", displayName.trim());
    fd.set("isDefault", String(senders.length === 0));
    startTransition(async () => {
      const result = await addEmailSender(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setLocalPart("");
      setDisplayName("");
      router.refresh();
    });
  }

  function remove(senderId: string) {
    const fd = new FormData();
    fd.set("senderId", senderId);
    startTransition(async () => {
      const result = await removeEmailSender(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="space-y-2 border-t border-border pt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">E-mail d&apos;envoi</p>

      {senders.length > 0 && (
        <ul className="space-y-1">
          {senders.map((s) => (
            <li key={s.id} className="flex items-center justify-between rounded-md border border-border px-2.5 py-1.5 text-sm">
              <span className="text-foreground">
                {s.local_part}@{domain.domain} {s.is_default && <span className="text-xs text-muted-foreground">(par défaut)</span>}
              </span>
              <button type="button" onClick={() => remove(s.id)} disabled={isPending} className="text-muted-foreground hover:text-destructive" aria-label="Retirer">
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {domain.status === "verified" ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-input">
            <Input value={localPart} onChange={(e) => setLocalPart(e.target.value)} placeholder="commercial" className="w-32 border-0" />
            <span className="pr-2 text-sm text-muted-foreground">@{domain.domain}</span>
          </div>
          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Nom affiché (optionnel)" className="w-48" />
          <Button size="sm" onClick={add} disabled={isPending || !localPart.trim()}>
            Ajouter
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Le domaine doit être vérifié avant de pouvoir créer une adresse d&apos;envoi.</p>
      )}
    </div>
  );
}
