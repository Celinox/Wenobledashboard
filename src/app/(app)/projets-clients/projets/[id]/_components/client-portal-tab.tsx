"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import type { Approval, PortalConfig, PortalMember, PortalStatus, TimelineEvent } from "@/lib/portal/types";
import { PORTAL_STATUS_LABELS } from "@/lib/portal/types";
import type { ShareableDocument, ShareableMilestone, ShareableTask } from "@/lib/portal/queries";
import { publishPortalChanges, setPortalStatus } from "@/lib/portal/actions";
import { PortalContentPanel } from "./portal-content-panel";
import { PortalAppearancePanel } from "./portal-appearance-panel";
import { PortalAccessPanel } from "./portal-access-panel";
import { PortalPreviewPanel } from "./portal-preview-panel";

const STATUS_ORDER: PortalStatus[] = ["not_activated", "draft", "active", "suspended", "archived"];

export function ClientPortalTab({
  projectId,
  projectName,
  config,
  members,
  timelineEvents,
  approvals,
  tasks,
  milestones,
  documents,
}: {
  projectId: string;
  projectName: string;
  config: PortalConfig | null;
  members: PortalMember[];
  timelineEvents: TimelineEvent[];
  approvals: Approval[];
  tasks: ShareableTask[];
  milestones: ShareableMilestone[];
  documents: ShareableDocument[];
}) {
  const router = useRouter();
  const [subTab, setSubTab] = useState<"contenu" | "apparence" | "acces" | "apercu">("contenu");
  const [isPending, startTransition] = useTransition();
  const status = config?.status ?? "not_activated";

  function handleStatusChange(next: PortalStatus) {
    const fd = new FormData();
    fd.set("projectId", projectId);
    fd.set("status", next);
    startTransition(async () => {
      const result = await setPortalStatus(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success(`Portail : ${PORTAL_STATUS_LABELS[next]}.`);
        router.refresh();
      }
    });
  }

  function handlePublish() {
    const fd = new FormData();
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await publishPortalChanges(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Modifications publiées côté client.");
        router.refresh();
      }
    });
  }

  const draftCount =
    tasks.filter((t) => t.client_visibility === "client" && t.publication_status === "draft").length +
    milestones.filter((m) => m.client_visibility === "client" && m.publication_status === "draft").length +
    documents.filter((d) => d.client_visibility === "client" && d.publication_status === "draft").length +
    timelineEvents.filter((e) => e.publication_status === "draft").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4">
        <div>
          <p className="font-medium text-foreground">Portail client</p>
          <p className="text-sm text-muted-foreground">
            Statut : <span className="font-medium text-foreground">{PORTAL_STATUS_LABELS[status]}</span>
            {config?.last_published_at && (
              <> · Dernière publication le {new Date(config.last_published_at).toLocaleDateString("fr-FR")}</>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={status} onValueChange={(v) => v && handleStatusChange(v as PortalStatus)}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder={PORTAL_STATUS_LABELS[status]}>{(v: string | null) => PORTAL_STATUS_LABELS[(v as PortalStatus) ?? status]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {STATUS_ORDER.map((s) => (
                <SelectItem key={s} value={s}>
                  {PORTAL_STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={handlePublish} disabled={isPending || draftCount === 0} variant={draftCount > 0 ? "default" : "outline"}>
            Publier les modifications{draftCount > 0 ? ` (${draftCount})` : ""}
          </Button>
        </div>
      </div>

      {status === "not_activated" && (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          Le portail n&apos;est pas activé — le client ne peut pas encore y accéder. Passe en « Brouillon » pour
          préparer le contenu, ou « Actif » pour ouvrir l&apos;accès.
        </p>
      )}

      <div className="flex gap-1 border-b border-border">
        {([
          ["contenu", "Contenu"],
          ["apparence", "Apparence"],
          ["acces", "Accès"],
          ["apercu", "Prévisualisation"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              subTab === key ? "border-accent-orange text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === "contenu" && (
        <PortalContentPanel
          projectId={projectId}
          tasks={tasks}
          milestones={milestones}
          documents={documents}
          timelineEvents={timelineEvents}
        />
      )}
      {subTab === "apparence" && <PortalAppearancePanel projectId={projectId} config={config} />}
      {subTab === "acces" && <PortalAccessPanel projectId={projectId} members={members} approvals={approvals} />}
      {subTab === "apercu" && <PortalPreviewPanel projectId={projectId} projectName={projectName} />}
    </div>
  );
}
