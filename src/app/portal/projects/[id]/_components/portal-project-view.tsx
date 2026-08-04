"use client";

import { useState } from "react";
import type { Approval, PortalConfig, PortalMemberRole, TimelineEvent } from "@/lib/portal/types";
import { TIMELINE_EVENT_TYPE_LABELS } from "@/lib/portal/types";
import type { PortalDocument, PortalMilestone, PortalTask } from "@/lib/portal/portal-queries";
import { ApprovalCard } from "./approval-card";
import { TaskCard } from "./task-card";

type ProjectSummary = {
  id: string;
  name: string;
  status: string;
  due_date: string | null;
  client_company: string | null;
  owner_name: string | null;
} | null;

const TABS = [
  ["overview", "Vue d'ensemble"],
  ["timeline", "Chronologie"],
  ["tasks", "Tâches partagées"],
  ["documents", "Documents"],
  ["approvals", "Retours et validations"],
] as const;

export function PortalProjectView({
  projectId,
  project,
  portal,
  timeline,
  milestones,
  tasks,
  documents,
  approvals,
  memberRole,
}: {
  projectId: string;
  project: ProjectSummary;
  portal: PortalConfig | null;
  timeline: TimelineEvent[];
  milestones: PortalMilestone[];
  tasks: PortalTask[];
  documents: PortalDocument[];
  approvals: Approval[];
  memberRole: PortalMemberRole;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("overview");
  const pendingApprovals = approvals.filter((a) => a.status === "sent" || a.status === "viewed");
  const nextMilestone = milestones[0];

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <p className="text-sm text-muted-foreground">{project?.client_company}</p>
        <h1 className="font-heading text-xl font-bold text-foreground">{portal?.title || project?.name}</h1>
        {portal?.welcome_message && <p className="mt-1 text-sm text-muted-foreground">{portal.welcome_message}</p>}
      </div>

      {pendingApprovals.length > 0 && (
        <div className="rounded-lg border border-accent-orange/40 bg-accent-orange/5 p-4">
          <h2 className="text-sm font-semibold text-foreground">À faire de votre côté</h2>
          <div className="mt-2 space-y-2">
            {pendingApprovals.map((a) => (
              <ApprovalCard key={a.id} approval={a} projectId={projectId} memberRole={memberRole} />
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              tab === key ? "border-accent-orange text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">Responsable Wenoble</p>
              <p className="font-medium text-foreground">{project?.owner_name ?? "—"}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">Prochain jalon</p>
              <p className="font-medium text-foreground">{nextMilestone ? nextMilestone.name : "—"}</p>
              {nextMilestone?.due_date && (
                <p className="text-xs text-muted-foreground">{new Date(nextMilestone.due_date).toLocaleDateString("fr-FR")}</p>
              )}
            </div>
          </div>
          {milestones.length > 0 && (
            <div>
              <h2 className="mb-2 text-sm font-semibold text-foreground">Parcours</h2>
              <div className="space-y-1.5">
                {milestones.map((m) => (
                  <div key={m.id} className="flex items-center gap-2 text-sm">
                    <span className="text-muted-foreground">
                      {m.status_label === "Atteint" ? "✓" : m.status_label === "En cours" ? "●" : "○"}
                    </span>
                    <span className="text-foreground">{m.name}</span>
                    <span className="text-xs text-muted-foreground">— {m.status_label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "timeline" && (
        <div className="space-y-3">
          {timeline.map((e) => (
            <div key={e.id} className="border-l-2 border-accent-orange/40 pl-4">
              <p className="text-xs text-muted-foreground">
                {new Date(e.event_date).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} · {TIMELINE_EVENT_TYPE_LABELS[e.event_type]}
              </p>
              <p className="font-medium text-foreground">{e.client_title || e.internal_title}</p>
              {e.client_description && <p className="mt-0.5 text-sm text-muted-foreground">{e.client_description}</p>}
            </div>
          ))}
          {timeline.length === 0 && <p className="text-sm text-muted-foreground">Rien à afficher pour l&apos;instant.</p>}
        </div>
      )}

      {tab === "tasks" && (
        <div className="space-y-2">
          {tasks.map((t) => (
            <TaskCard key={t.id} task={t} projectId={projectId} readOnly={memberRole === "observer"} />
          ))}
          {tasks.length === 0 && <p className="text-sm text-muted-foreground">Aucune tâche partagée pour l&apos;instant.</p>}
        </div>
      )}

      {tab === "documents" && (
        <div className="space-y-2">
          {documents.map((d) => (
            <a
              key={d.id}
              href={d.external_url ?? "#"}
              target="_blank"
              rel="noreferrer"
              className="block rounded-lg border border-border p-3 text-sm hover:bg-muted"
            >
              <p className="font-medium text-foreground">{d.name}</p>
              <p className="text-xs text-muted-foreground">{new Date(d.created_at).toLocaleDateString("fr-FR")}</p>
            </a>
          ))}
          {documents.length === 0 && <p className="text-sm text-muted-foreground">Aucun document partagé pour l&apos;instant.</p>}
        </div>
      )}

      {tab === "approvals" && (
        <div className="space-y-2">
          {approvals.map((a) => (
            <ApprovalCard key={a.id} approval={a} projectId={projectId} memberRole={memberRole} />
          ))}
          {approvals.length === 0 && <p className="text-sm text-muted-foreground">Aucune demande de validation.</p>}
        </div>
      )}
    </main>
  );
}
