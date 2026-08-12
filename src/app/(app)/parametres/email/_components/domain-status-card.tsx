"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import type { EmailDomain } from "@/lib/email/types";
import { removeEmailDomain } from "@/lib/email/actions";
import { DnsRecordsPanel } from "./dns-records-panel";
import { VerifyDnsButton } from "./verify-dns-button";
import { EmailSendersList } from "./email-senders-list";
import type { EmailSender } from "@/lib/email/types";

const STATUS_LABELS: Record<EmailDomain["status"], string> = {
  verified: "Domaine vérifié",
  pending: "En attente de vérification",
  failed: "Configuration incorrecte",
};

const STATUS_DOT: Record<EmailDomain["status"], string> = {
  verified: "bg-success",
  pending: "bg-muted-foreground",
  failed: "bg-destructive",
};

export function DomainStatusCard({ domain, senders }: { domain: EmailDomain; senders: EmailSender[] }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function remove() {
    const fd = new FormData();
    fd.set("domainId", domain.id);
    startTransition(async () => {
      const result = await removeEmailDomain(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="space-y-4 rounded-lg border border-border p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-foreground">{domain.domain}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className={`size-1.5 rounded-full ${STATUS_DOT[domain.status]}`} />
            {STATUS_LABELS[domain.status]}
          </p>
          {domain.last_checked_at && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              Dernière vérification : {new Date(domain.last_checked_at).toLocaleString("fr-FR")}
            </p>
          )}
          {domain.last_check_error && <p className="mt-0.5 text-xs text-destructive">{domain.last_check_error}</p>}
        </div>
        <button type="button" onClick={remove} disabled={isPending} className="text-muted-foreground hover:text-destructive" aria-label="Supprimer le domaine">
          <Trash2 className="size-4" />
        </button>
      </div>

      {domain.status !== "verified" && (
        <div className="rounded-md bg-muted/40 p-3">
          <DnsRecordsPanel records={domain.dns_records} />
        </div>
      )}

      <VerifyDnsButton domainId={domain.id} />

      <EmailSendersList domain={domain} senders={senders} />
    </div>
  );
}
