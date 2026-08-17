"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { TICKET_INTERNAL_STATUS_LABELS, TICKET_PRIORITY_INTERNAL_LABELS, TICKET_TYPE_LABELS } from "@/lib/tickets/types";

export function SupportFilters({ members, currentUserId }: { members: { id: string; full_name: string | null }[]; currentUserId: string }) {
  const searchParams = useSearchParams();

  function hrefWith(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) params.delete(key);
      else params.set(key, value);
    }
    return `/support?${params.toString()}`;
  }

  const view = searchParams.get("view") ?? "pipeline";
  const assignee = searchParams.get("assignee");

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex gap-1 rounded-lg border border-border p-0.5">
        <Link href={hrefWith({ view: "pipeline" })} className={`rounded-md px-2.5 py-1 text-sm ${view === "pipeline" ? "bg-accent-orange/10 text-accent-orange" : "text-muted-foreground"}`}>
          Pipeline
        </Link>
        <Link href={hrefWith({ view: "liste" })} className={`rounded-md px-2.5 py-1 text-sm ${view === "liste" ? "bg-accent-orange/10 text-accent-orange" : "text-muted-foreground"}`}>
          Liste
        </Link>
      </div>

      <Link href={hrefWith({ assignee: assignee === currentUserId ? null : currentUserId })} className={`rounded-lg border px-2.5 py-1 text-sm ${assignee === currentUserId ? "border-accent-orange text-accent-orange" : "border-border text-muted-foreground"}`}>
        Mes tickets
      </Link>

      <select
        className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground"
        defaultValue={assignee ?? ""}
        onChange={(e) => (window.location.href = hrefWith({ assignee: e.target.value || null }))}
      >
        <option value="">Tous les responsables</option>
        <option value="unassigned">Sans responsable</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.full_name ?? "—"}
          </option>
        ))}
      </select>

      <select
        className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground"
        defaultValue={searchParams.get("status") ?? ""}
        onChange={(e) => (window.location.href = hrefWith({ status: e.target.value || null }))}
      >
        <option value="">Tous les statuts</option>
        {Object.entries(TICKET_INTERNAL_STATUS_LABELS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>

      <select
        className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground"
        defaultValue={searchParams.get("priority") ?? ""}
        onChange={(e) => (window.location.href = hrefWith({ priority: e.target.value || null }))}
      >
        <option value="">Toutes priorités</option>
        {Object.entries(TICKET_PRIORITY_INTERNAL_LABELS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>

      <select
        className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground"
        defaultValue={searchParams.get("type") ?? ""}
        onChange={(e) => (window.location.href = hrefWith({ type: e.target.value || null }))}
      >
        <option value="">Tous les types</option>
        {Object.entries(TICKET_TYPE_LABELS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </div>
  );
}
