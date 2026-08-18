"use client";

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import type { AuditLogEntry } from "@/lib/audit/types";
import { actionLabel, moduleLabel, fieldLabel } from "@/lib/audit/labels";

const ACTOR_TYPE_LABELS: Record<string, string> = {
  user: "Utilisateur Wenoble",
  client: "Compte client",
  system: "Système Wenoble",
  automation: "Automatisation",
  integration: "Intégration",
};

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "medium" }).format(new Date(iso));
}

function formatValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

// Panneau détail (§5) : événement, utilisateur, objet, modifications
// avant/après en clair, puis contexte technique (IP/user agent/request ID)
// réservé aux profils avec `audit.view_sensitive` (§46 — jamais dans la
// table principale, jamais visible pour tout le monde).
export function AuditLogDetailSheet({
  log,
  open,
  onOpenChange,
  canViewSensitive,
}: {
  log: AuditLogEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canViewSensitive: boolean;
}) {
  if (!log) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-y-auto p-6 sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{actionLabel(log.action)}</SheetTitle>
        </SheetHeader>

        <div className="mt-4 space-y-5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-muted-foreground">Utilisateur</p>
              <p className="font-medium text-foreground">{log.actor_name}</p>
              <Badge variant="secondary" className="mt-1 text-[10px]">
                {ACTOR_TYPE_LABELS[log.actor_type] ?? log.actor_type}
              </Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Date</p>
              <p className="font-medium text-foreground">{formatDateTime(log.created_at)}</p>
            </div>
          </div>

          {log.entity_label && (
            <div>
              <p className="text-xs text-muted-foreground">Objet</p>
              <p className="font-medium text-foreground">
                {log.entity_label} <span className="text-xs text-muted-foreground">· {moduleLabel(log.module)}</span>
              </p>
            </div>
          )}

          {log.changes && log.changes.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs text-muted-foreground">
                {log.changes.length} modification{log.changes.length > 1 ? "s" : ""}
              </p>
              <div className="space-y-1.5">
                {log.changes.map((c, i) => (
                  <div key={i} className="rounded-lg border border-border p-2">
                    <p className="text-xs font-medium text-foreground">{fieldLabel(c.field)}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatValue(c.oldValue)} <span className="text-foreground">→</span> {formatValue(c.newValue)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {log.metadata && Object.keys(log.metadata).length > 0 && (
            <div>
              <p className="text-xs text-muted-foreground">Détails</p>
              <pre className="mt-1 overflow-x-auto rounded-lg border border-border bg-surface-subtle p-2 text-[11px] text-muted-foreground">
                {JSON.stringify(log.metadata, null, 2)}
              </pre>
            </div>
          )}

          <div>
            <p className="mb-1.5 text-xs text-muted-foreground">Contexte</p>
            <div className="space-y-1 text-xs text-muted-foreground">
              <p>
                Workspace : <span className="text-foreground">{log.workspace_id}</span>
              </p>
              <p>
                Source : <span className="text-foreground">{log.source}</span>
              </p>
              {canViewSensitive ? (
                <>
                  <p>
                    Request ID : <span className="text-foreground">{log.request_id ?? "—"}</span>
                  </p>
                  <p>
                    IP : <span className="text-foreground">{log.ip_address ?? "—"}</span>
                  </p>
                  <p>
                    User agent : <span className="break-all text-foreground">{log.user_agent ?? "—"}</span>
                  </p>
                </>
              ) : (
                <p className="italic">Détails techniques réservés aux administrateurs.</p>
              )}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
