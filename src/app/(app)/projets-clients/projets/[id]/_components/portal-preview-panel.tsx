"use client";

import { useEffect, useState } from "react";
import { Eye } from "lucide-react";
import { TIMELINE_EVENT_TYPE_LABELS } from "@/lib/portal/types";
import { getPortalPreviewData } from "@/lib/portal/actions";

type PreviewData = Awaited<ReturnType<typeof getPortalPreviewData>>;

export function PortalPreviewPanel({ projectId, projectName }: { projectId: string; projectName: string }) {
  const [data, setData] = useState<PreviewData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getPortalPreviewData(projectId).then((result) => {
      if (!cancelled) {
        setData(result);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  if (loading) return <p className="text-sm text-muted-foreground">Chargement de la prévisualisation…</p>;
  if (!data || "error" in data) return <p className="text-sm text-destructive">{data && "error" in data ? data.error : "Erreur."}</p>;

  const { overview, timeline, milestones, tasks, documents, approvals } = data;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-lg border border-accent-orange/40 bg-accent-orange/10 px-3 py-2 text-sm text-accent-orange">
        <Eye className="size-4" />
        Mode prévisualisation — c&apos;est exactement ce que le client verra (données réellement publiées uniquement).
      </div>

      <div className="mx-auto max-w-md rounded-xl border border-border p-5">
        <p className="text-xs text-muted-foreground">{overview.project?.client_company}</p>
        <h2 className="font-heading text-lg font-semibold text-foreground">{overview.portal?.title || projectName}</h2>
        {overview.portal?.welcome_message && <p className="mt-1 text-sm text-muted-foreground">{overview.portal.welcome_message}</p>}
        <div className="mt-3 space-y-1 text-sm">
          <p>
            Responsable : <span className="font-medium text-foreground">{overview.project?.owner_name ?? "—"}</span>
          </p>
          {overview.project?.due_date && (
            <p>
              Échéance : <span className="font-medium text-foreground">{new Date(overview.project.due_date).toLocaleDateString("fr-FR")}</span>
            </p>
          )}
        </div>

        {approvals.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">À faire de votre côté</h3>
            {approvals.map((a) => (
              <div key={a.id} className="mt-1.5 rounded-lg border border-border p-2 text-sm">
                {a.title}
              </div>
            ))}
          </div>
        )}

        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Chronologie</h3>
          <div className="mt-1.5 space-y-2">
            {timeline.map((e) => (
              <div key={e.id} className="border-l-2 border-accent-orange/40 pl-3 text-sm">
                <p className="text-xs text-muted-foreground">
                  {new Date(e.event_date).toLocaleDateString("fr-FR")} · {TIMELINE_EVENT_TYPE_LABELS[e.event_type]}
                </p>
                <p className="font-medium text-foreground">{e.client_title || e.internal_title}</p>
                {e.client_description && <p className="text-xs text-muted-foreground">{e.client_description}</p>}
              </div>
            ))}
            {timeline.length === 0 && <p className="text-sm text-muted-foreground">Aucun événement publié.</p>}
          </div>
        </div>

        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Jalons ({milestones.length})</h3>
          <div className="mt-1.5 space-y-1">
            {milestones.map((m) => (
              <p key={m.id} className="text-sm">
                {m.name} — <span className="text-muted-foreground">{m.status_label}</span>
              </p>
            ))}
            {milestones.length === 0 && <p className="text-sm text-muted-foreground">Aucun jalon publié.</p>}
          </div>
        </div>

        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tâches partagées ({tasks.length})</h3>
          <div className="mt-1.5 space-y-1">
            {tasks.map((t) => (
              <p key={t.id} className="text-sm">
                {t.title} — <span className="text-muted-foreground">{t.status_label}</span>
              </p>
            ))}
            {tasks.length === 0 && <p className="text-sm text-muted-foreground">Aucune tâche publiée.</p>}
          </div>
        </div>

        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Documents ({documents.length})</h3>
          <div className="mt-1.5 space-y-1">
            {documents.map((d) => (
              <p key={d.id} className="text-sm">
                {d.name}
              </p>
            ))}
            {documents.length === 0 && <p className="text-sm text-muted-foreground">Aucun document publié.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
