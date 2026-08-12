"use client";

import type { EmailDomain, EmailSender } from "@/lib/email/types";
import { ConnectProviderForm } from "./connect-provider-form";
import { DomainForm } from "./domain-form";
import { DomainStatusCard } from "./domain-status-card";

type Connection = {
  id: string;
  status: string;
  external_account_name: string | null;
  last_connected_at: string | null;
  last_error_message: string | null;
} | null;

export function EmailSettingsView({
  connection,
  domains,
  sendersByDomain,
}: {
  connection: Connection;
  domains: EmailDomain[];
  sendersByDomain: Record<string, EmailSender[]>;
}) {
  const isConnected = connection?.status === "connected";

  if (!isConnected) {
    return (
      <div className="space-y-4">
        <ConnectProviderForm />
        {connection?.status === "error" && connection.last_error_message && (
          <p className="text-xs text-destructive">{connection.last_error_message}</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
        <span className="text-foreground">Resend connecté</span>
        <span className="text-xs text-muted-foreground">
          {connection.last_connected_at && `Depuis le ${new Date(connection.last_connected_at).toLocaleDateString("fr-FR")}`}
        </span>
      </div>

      <DomainForm />

      {domains.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun domaine configuré pour l&apos;instant.</p>
      ) : (
        <div className="space-y-3">
          {domains.map((d) => (
            <DomainStatusCard key={d.id} domain={d} senders={sendersByDomain[d.id] ?? []} />
          ))}
        </div>
      )}
    </div>
  );
}
