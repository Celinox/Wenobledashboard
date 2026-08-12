"use client";

import { toast } from "sonner";
import { Check, Copy, X } from "lucide-react";
import type { EmailDnsRecord } from "@/lib/email/types";

function recordStatusIcon(status: EmailDnsRecord["status"]) {
  if (status === "verified") return <Check className="size-3.5 text-success" />;
  if (status === "failed") return <X className="size-3.5 text-destructive" />;
  return <span className="size-1.5 rounded-full bg-muted-foreground" />;
}

// Reflète exactement les enregistrements retournés par Resend pour CE
// domaine — jamais une liste SPF/DKIM/DMARC/MX supposée à l'avance.
export function DnsRecordsPanel({ records }: { records: EmailDnsRecord[] }) {
  if (records.length === 0) {
    return <p className="text-xs text-muted-foreground">Aucun enregistrement DNS retourné pour ce domaine.</p>;
  }

  function copy(value: string) {
    navigator.clipboard.writeText(value).then(() => toast.success("Copié."));
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Configuration DNS</p>
      <div className="space-y-2">
        {records.map((r, i) => (
          <div key={`${r.type}-${r.name}-${i}`} className="rounded-lg border border-border p-3 text-xs">
            <div className="mb-1.5 flex items-center gap-2">
              {recordStatusIcon(r.status)}
              <span className="font-semibold text-foreground">{r.record ?? r.type}</span>
              <span className="text-muted-foreground">{r.type}</span>
              {r.status && <span className="text-muted-foreground">{r.status}</span>}
            </div>
            <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1">
              <dt className="text-muted-foreground">Nom</dt>
              <dd className="truncate font-mono text-foreground">{r.name}</dd>
              <button type="button" onClick={() => copy(r.name)} className="text-muted-foreground hover:text-foreground" aria-label="Copier le nom">
                <Copy className="size-3.5" />
              </button>
              <dt className="text-muted-foreground">Valeur</dt>
              <dd className="truncate font-mono text-foreground">{r.value}</dd>
              <button type="button" onClick={() => copy(r.value)} className="text-muted-foreground hover:text-foreground" aria-label="Copier la valeur">
                <Copy className="size-3.5" />
              </button>
              {r.priority != null && (
                <>
                  <dt className="text-muted-foreground">Priorité</dt>
                  <dd className="text-foreground">{r.priority}</dd>
                  <span />
                </>
              )}
            </dl>
          </div>
        ))}
      </div>
    </div>
  );
}
