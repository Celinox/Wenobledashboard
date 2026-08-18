"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { AuditLogEntry } from "@/lib/audit/types";
import { actionLabel, moduleLabel, fieldLabel } from "@/lib/audit/labels";
import { AuditLogDetailSheet } from "./audit-log-detail-sheet";

const SOURCE_LABELS: Record<string, string> = {
  web: "Web",
  mobile: "Mobile",
  api: "API",
  automation: "Automatisation",
  fireflies: "Fireflies",
  qonto: "Qonto",
  google: "Google",
  system: "Système",
  import: "Import",
};

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

/** Résumé "avant → après" en une ligne — le détail complet reste dans le panneau (§4). */
function changesSummary(log: AuditLogEntry): string {
  if (!log.changes || log.changes.length === 0) return "—";
  if (log.changes.length === 1) {
    const c = log.changes[0];
    return `${fieldLabel(c.field)} : ${c.oldValue ?? "—"} → ${c.newValue ?? "—"}`;
  }
  return `${log.changes.length} modifications`;
}

export function AuditLogTable({
  logs,
  page,
  pageSize,
  total,
  canViewSensitive,
}: {
  logs: AuditLogEntry[];
  page: number;
  pageSize: number;
  total: number;
  canViewSensitive: boolean;
}) {
  const searchParams = useSearchParams();
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function pageHref(p: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(p));
    return `/admin/journal-activite?${params.toString()}`;
  }

  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="px-3 py-2 font-medium">Date / heure</th>
              <th className="px-3 py-2 font-medium">Utilisateur</th>
              <th className="px-3 py-2 font-medium">Action</th>
              <th className="px-3 py-2 font-medium">Module</th>
              <th className="px-3 py-2 font-medium">Objet</th>
              <th className="px-3 py-2 font-medium">Modification</th>
              <th className="px-3 py-2 font-medium">Source</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr
                key={log.id}
                className="cursor-pointer border-b border-border last:border-0 hover:bg-surface-subtle"
                onClick={() => setSelected(log)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelected(log);
                  }
                }}
              >
                <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{formatDateTime(log.created_at)}</td>
                <td className="px-3 py-2 text-foreground">{log.actor_name}</td>
                <td className="px-3 py-2 text-foreground">{actionLabel(log.action)}</td>
                <td className="px-3 py-2 text-muted-foreground">{moduleLabel(log.module)}</td>
                <td className="max-w-48 truncate px-3 py-2 text-muted-foreground" title={log.entity_label ?? undefined}>
                  {log.entity_label ?? "—"}
                </td>
                <td className="max-w-64 truncate px-3 py-2 text-muted-foreground" title={changesSummary(log)}>
                  {changesSummary(log)}
                </td>
                <td className="px-3 py-2 text-muted-foreground">{SOURCE_LABELS[log.source] ?? log.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {page} / {totalPages}
          </span>
          <div className="flex gap-2">
            {page > 1 ? (
              <Link href={pageHref(page - 1)} className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 hover:bg-surface-subtle">
                <ChevronLeft className="size-3.5" /> Précédent
              </Link>
            ) : (
              <span className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 opacity-40">
                <ChevronLeft className="size-3.5" /> Précédent
              </span>
            )}
            {page < totalPages ? (
              <Link href={pageHref(page + 1)} className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 hover:bg-surface-subtle">
                Suivant <ChevronRight className="size-3.5" />
              </Link>
            ) : (
              <span className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 opacity-40">
                Suivant <ChevronRight className="size-3.5" />
              </span>
            )}
          </div>
        </div>
      )}

      <AuditLogDetailSheet log={selected} open={selected !== null} onOpenChange={(open) => !open && setSelected(null)} canViewSensitive={canViewSensitive} />
    </>
  );
}
