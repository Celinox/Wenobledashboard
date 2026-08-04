"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { TimelineEvent, TimelineEventType } from "@/lib/portal/types";
import { TIMELINE_EVENT_TYPE_LABELS } from "@/lib/portal/types";
import type { ShareableDocument, ShareableMilestone, ShareableTask } from "@/lib/portal/queries";
import {
  createTimelineEvent,
  deleteTimelineEvent,
  publishTimelineEvent,
  setDocumentClientVisibility,
  setMilestoneClientVisibility,
  setTaskClientVisibility,
} from "@/lib/portal/actions";

function VisibilityToggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} className="size-3.5" />
      Visible client
    </label>
  );
}

function TaskRow({ task, projectId }: { task: ShareableTask; projectId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const isClient = task.client_visibility === "client";

  function toggle(next: boolean) {
    const fd = new FormData();
    fd.set("taskId", task.id);
    fd.set("projectId", projectId);
    fd.set("clientVisibility", next ? "client" : "internal");
    startTransition(async () => {
      const result = await setTaskClientVisibility(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
    if (next) setExpanded(true);
  }

  function saveDetails(formData: FormData) {
    formData.set("taskId", task.id);
    formData.set("projectId", projectId);
    formData.set("clientVisibility", "client");
    startTransition(async () => {
      const result = await setTaskClientVisibility(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Tâche mise à jour.");
        router.refresh();
      }
    });
  }

  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{task.title}</p>
          {isClient && task.publication_status === "draft" && <p className="text-xs text-warning">Brouillon — pas encore publié</p>}
        </div>
        <VisibilityToggle checked={isClient} onChange={toggle} disabled={isPending} />
      </div>
      {isClient && (
        <div className="mt-2">
          <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setExpanded((v) => !v)}>
            {expanded ? "Masquer les détails client" : "Personnaliser pour le client"}
          </button>
          {expanded && (
            <form action={saveDetails} className="mt-2 space-y-2">
              <Input name="clientTitle" placeholder="Titre client (facultatif)" defaultValue={task.client_title ?? ""} />
              <Textarea name="clientDescription" placeholder="Description client (facultatif)" defaultValue={task.client_description ?? ""} rows={2} />
              <Input name="clientActionNeeded" placeholder="Action attendue du client (facultatif)" defaultValue={task.client_action_needed ?? ""} />
              <Button type="submit" size="sm" disabled={isPending}>
                Enregistrer
              </Button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function MilestoneRow({ milestone, projectId }: { milestone: ShareableMilestone; projectId: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const isClient = milestone.client_visibility === "client";

  function toggle(next: boolean) {
    const fd = new FormData();
    fd.set("milestoneId", milestone.id);
    fd.set("projectId", projectId);
    fd.set("clientVisibility", next ? "client" : "internal");
    startTransition(async () => {
      const result = await setMilestoneClientVisibility(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
      <p className="truncate font-medium text-foreground">{milestone.client_title || milestone.name}</p>
      <VisibilityToggle checked={isClient} onChange={toggle} disabled={isPending} />
    </div>
  );
}

function DocumentRow({ document, projectId }: { document: ShareableDocument; projectId: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const isClient = document.client_visibility === "client";

  function toggle(next: boolean) {
    const fd = new FormData();
    fd.set("documentId", document.id);
    fd.set("projectId", projectId);
    fd.set("clientVisibility", next ? "client" : "internal");
    startTransition(async () => {
      const result = await setDocumentClientVisibility(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
      <p className="truncate font-medium text-foreground">{document.name}</p>
      <VisibilityToggle checked={isClient} onChange={toggle} disabled={isPending} />
    </div>
  );
}

function TimelineRow({ event, projectId }: { event: TimelineEvent; projectId: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function publish() {
    const fd = new FormData();
    fd.set("eventId", event.id);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await publishTimelineEvent(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function remove() {
    const fd = new FormData();
    fd.set("eventId", event.id);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await deleteTimelineEvent(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">{event.client_title || event.internal_title}</p>
        <p className="text-xs text-muted-foreground">
          {TIMELINE_EVENT_TYPE_LABELS[event.event_type]} · {new Date(event.event_date).toLocaleDateString("fr-FR")} ·{" "}
          {event.publication_status === "published" ? "Publié" : "Brouillon"}
        </p>
      </div>
      <div className="flex shrink-0 gap-1">
        {event.publication_status === "draft" && (
          <Button variant="outline" size="icon-sm" onClick={publish} disabled={isPending} aria-label="Publier">
            <Send className="size-3.5" />
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" onClick={remove} disabled={isPending} className="text-destructive" aria-label="Supprimer">
          <Trash2 className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}

function NewTimelineEventForm({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [eventType, setEventType] = useState<TimelineEventType>("update");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    formData.set("projectId", projectId);
    formData.set("eventType", eventType);
    startTransition(async () => {
      const result = await createTimelineEvent(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Événement ajouté à la chronologie.");
        setOpen(false);
        router.refresh();
      }
    });
  }

  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Plus className="size-4" />
        Ajouter un événement
      </Button>
    );
  }

  return (
    <form action={handleSubmit} className="space-y-2 rounded-lg border border-border p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Input name="internalTitle" placeholder="Titre interne" required />
        <Input name="eventDate" type="date" required />
      </div>
      <Input name="clientTitle" placeholder="Titre client (facultatif — sinon le titre interne est utilisé)" />
      <Textarea name="clientDescription" placeholder="Message client (ton, contexte, action attendue…)" rows={2} />
      <Select value={eventType} onValueChange={(v) => v && setEventType(v as TimelineEventType)}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Type d'événement">{(v: string | null) => TIMELINE_EVENT_TYPE_LABELS[(v as TimelineEventType) ?? "update"]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {Object.entries(TIMELINE_EVENT_TYPE_LABELS).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          Créer (brouillon)
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Annuler
        </Button>
      </div>
    </form>
  );
}

export function PortalContentPanel({
  projectId,
  tasks,
  milestones,
  documents,
  timelineEvents,
}: {
  projectId: string;
  tasks: ShareableTask[];
  milestones: ShareableMilestone[];
  documents: ShareableDocument[];
  timelineEvents: TimelineEvent[];
}) {
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-2 text-sm font-semibold text-foreground">Chronologie</h3>
        <div className="space-y-1.5">
          {timelineEvents.map((event) => (
            <TimelineRow key={event.id} event={event} projectId={projectId} />
          ))}
          <NewTimelineEventForm projectId={projectId} />
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-foreground">Jalons ({milestones.length})</h3>
        <div className="space-y-1.5">
          {milestones.map((m) => (
            <MilestoneRow key={m.id} milestone={m} projectId={projectId} />
          ))}
          {milestones.length === 0 && <p className="text-sm text-muted-foreground">Aucun jalon dans ce projet.</p>}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-foreground">Tâches ({tasks.length})</h3>
        <div className="space-y-1.5">
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} projectId={projectId} />
          ))}
          {tasks.length === 0 && <p className="text-sm text-muted-foreground">Aucune tâche dans ce projet.</p>}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-foreground">Documents ({documents.length})</h3>
        <div className="space-y-1.5">
          {documents.map((d) => (
            <DocumentRow key={d.id} document={d} projectId={projectId} />
          ))}
          {documents.length === 0 && <p className="text-sm text-muted-foreground">Aucun document dans ce projet.</p>}
        </div>
      </section>
    </div>
  );
}
