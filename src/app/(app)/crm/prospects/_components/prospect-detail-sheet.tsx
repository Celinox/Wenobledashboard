"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { createClient } from "@/lib/supabase/client";
import type { ProfileRow, ProspectRow } from "@/lib/crm/queries";
import type { Activity, Note, Comment, Task } from "@/lib/crm/types";
import { updateProspect, deleteProspect, archiveProspect } from "../actions";
import { ProspectForm } from "./prospect-form";
import { NotesPanel } from "@/components/crm/notes-panel";
import { CommentsPanel } from "@/components/crm/comments-panel";
import { TasksPanel } from "@/components/crm/tasks-panel";
import { QuickFollowUpButton } from "@/components/crm/quick-follow-up-button";
import { EntityActionsMenu } from "@/components/crm/entity-actions-menu";
import { HistorySection } from "@/components/crm/history/history-section";
import { FirefliesSearchButton } from "./fireflies-search-button";
import { autoSyncFirefliesForProspect } from "@/lib/crm/fireflies-search";
import { getNotePreviewText } from "@/lib/crm/rich-text";

const dealStatusLabel: Record<string, string> = {
  open: "En cours",
  won: "Gagnée",
  lost: "Perdue",
};

export function ProspectDetailSheet({
  prospect,
  open,
  onOpenChange,
  profiles,
  currentProfileId,
  linkedDeals,
}: {
  prospect: ProspectRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profiles: ProfileRow[];
  currentProfileId: string | null;
  linkedDeals: { id: string; name: string; status: string; current_phase: "crm" | "sales" | "closed" }[];
}) {
  const router = useRouter();

  const [activities, setActivities] = useState<Activity[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);
  const [firefliesStatus, setFirefliesStatus] = useState<
    "idle" | "syncing" | "done" | "error" | "not_connected" | "no_email"
  >("idle");
  const [firefliesErrorMessage, setFirefliesErrorMessage] = useState<string | null>(null);
  const [historyReloadTick, setHistoryReloadTick] = useState(0);
  // Garde-fou côté client (§6) : une vraie ouverture de fiche par
  // prospect.id ne doit déclencher qu'une seule synchro, même avec le
  // double montage du React Strict Mode ou un rerender du parent.
  const syncedProspectIdRef = useRef<string | null>(null);

  const refetch = useCallback(
    (showLoading = false) => {
      if (!prospect) return;
      if (showLoading) setLoading(true);
      const supabase = createClient();

      Promise.all([
        supabase
          .from("activities")
          .select("id, entity_type, entity_id, type, payload, created_at, actor:profiles(id, full_name, email)")
          .eq("entity_type", "prospect")
          .eq("entity_id", prospect.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("notes")
          .select("id, entity_type, entity_id, content, pinned, created_at, updated_at, author:profiles(id, full_name, email)")
          .eq("entity_type", "prospect")
          .eq("entity_id", prospect.id)
          .order("pinned", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("comments")
          .select("id, entity_type, entity_id, content, mentioned_user_ids, created_at, updated_at, author:profiles(id, full_name, email)")
          .eq("entity_type", "prospect")
          .eq("entity_id", prospect.id)
          .order("created_at", { ascending: true }),
        supabase
          .from("tasks")
          .select(
            "id, title, description, type, status, priority, due_date, due_time, reminder, deal_id, prospect_id, created_at, completed_at, assignee:profiles!tasks_assignee_id_fkey(id, full_name, email), deal:deals(id, name), prospect:prospects(id, first_name, last_name)"
          )
          .eq("prospect_id", prospect.id)
          .order("due_date", { ascending: true, nullsFirst: false }),
      ]).then(([activitiesRes, notesRes, commentsRes, tasksRes]) => {
        setActivities((activitiesRes.data as unknown as Activity[]) ?? []);
        setNotes((notesRes.data as unknown as Note[]) ?? []);
        setComments((commentsRes.data as unknown as Comment[]) ?? []);
        setTasks((tasksRes.data as unknown as Task[]) ?? []);
        setLoading(false);
      });
    },
    [prospect]
  );

  useEffect(() => {
    if (!open || !prospect) return;
    refetch(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prospect?.id]);

  useEffect(() => {
    if (!open || !prospect) return;
    // Ouverture réelle de la fiche uniquement — jamais depuis un
    // préchargement de route (ce composant ne rend/monte qu'au clic sur un
    // prospect, jamais au survol) ni un simple changement d'onglet interne.
    if (syncedProspectIdRef.current === prospect.id) return;
    syncedProspectIdRef.current = prospect.id;

    setFirefliesStatus("syncing");
    autoSyncFirefliesForProspect(prospect.id).then((result) => {
      if (result.status === "skipped_fresh" || result.status === "done") {
        setFirefliesStatus("done");
        if (result.status === "done" && (result.newCount > 0 || result.updatedCount > 0)) {
          setHistoryReloadTick((t) => t + 1);
        }
      } else if (result.status === "skipped_no_email") {
        setFirefliesStatus("no_email");
      } else if (result.status === "skipped_not_connected") {
        setFirefliesStatus("not_connected");
      } else {
        const message = "message" in result ? result.message : null;
        if (message) console.error("Fireflies auto-sync:", message);
        setFirefliesErrorMessage(message);
        setFirefliesStatus("error");
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prospect?.id]);

  if (!prospect) return null;

  const pinnedNotes = notes.filter((n) => n.pinned);
  const nextTask = tasks.find((t) => t.status !== "done" && t.status !== "cancelled");

  async function handleDelete() {
    const fd = new FormData();
    fd.set("id", prospect!.id);
    const result = await deleteProspect(fd);
    if (result?.error) return { error: result.error };
    toast.success("Prospect supprimé");
    router.refresh();
    onOpenChange(false);
  }

  async function handleArchive(archived: boolean) {
    const fd = new FormData();
    fd.set("id", prospect!.id);
    fd.set("archived", String(archived));
    const result = await archiveProspect(fd);
    if (result?.error) return { error: result.error };
    router.refresh();
  }

  // Navigation cliente immédiate vers l'affaire liée : une affaire encore en
  // CRM s'ouvre sur le board Affaires, une affaire transférée s'ouvre sur le
  // Kanban Vente — jamais de fiche approximative reconstruite ici.
  function openDeal(deal: { id: string; current_phase: "crm" | "sales" | "closed" }) {
    if (deal.current_phase === "crm") {
      router.push(`/crm/affaires?deal=${deal.id}`);
    } else {
      router.push(`/ventes?deal=${deal.id}`);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl lg:max-w-4xl">
        <SheetHeader>
          <div className="flex items-start justify-between gap-2">
            <div>
              <SheetTitle className="text-xl">
                {prospect.first_name} {prospect.last_name}
              </SheetTitle>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                {prospect.company && <span>{prospect.company}</span>}
                {prospect.job_title && <span>· {prospect.job_title}</span>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <QuickFollowUpButton
              title={`Relancer ${prospect.first_name} ${prospect.last_name}`}
              assigneeId={prospect.owner_id ?? currentProfileId ?? ""}
              prospectId={prospect.id}
              onCreated={() => refetch()}
            />
            {linkedDeals.length === 1 && (
              <Button variant="outline" size="sm" onClick={() => openDeal(linkedDeals[0])}>
                Ouvrir l&apos;affaire
              </Button>
            )}
          </div>
        </SheetHeader>

        <div className="px-4 pb-6">
          <Tabs defaultValue="apercu">
            <TabsList>
              <TabsTrigger value="apercu">Aperçu</TabsTrigger>
              <TabsTrigger value="historique">Historique</TabsTrigger>
              <TabsTrigger value="affaires">Affaires</TabsTrigger>
              <TabsTrigger value="taches">Tâches</TabsTrigger>
            </TabsList>

            <TabsContent value="apercu" className="space-y-6 pt-4">
              {pinnedNotes.length > 0 && (
                <div className="space-y-1.5 rounded-md bg-accent-orange/5 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Notes épinglées
                  </p>
                  {pinnedNotes.map((note) => (
                    <p key={note.id} className="text-sm">
                      {getNotePreviewText(note.content)}
                    </p>
                  ))}
                </div>
              )}

              <ProspectForm
                action={updateProspect}
                prospectId={prospect.id}
                profiles={profiles}
                submitLabel="Enregistrer"
                onSuccess={() => refetch()}
                defaultValues={{
                  firstName: prospect.first_name,
                  lastName: prospect.last_name,
                  company: prospect.company,
                  email: prospect.email,
                  phone: prospect.phone,
                  jobTitle: prospect.job_title,
                  ownerId: prospect.owner_id,
                  status: prospect.status,
                  source: prospect.source,
                  location: prospect.location,
                  note: prospect.note,
                }}
              />

              {loading ? (
                <p className="text-sm text-muted-foreground">Chargement...</p>
              ) : (
                <>
                  <div>
                    <p className="mb-2 text-sm font-medium">Notes internes</p>
                    <NotesPanel
                      entityType="prospect"
                      entityId={prospect.id}
                      notes={notes}
                      onChanged={() => refetch()}
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-sm font-medium">Commentaires</p>
                    <CommentsPanel
                      entityType="prospect"
                      entityId={prospect.id}
                      comments={comments}
                      profiles={profiles}
                      onChanged={() => refetch()}
                    />
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="historique" className="space-y-3 pt-4">
              <FirefliesSearchButton
                prospectId={prospect.id}
                hasEmail={Boolean(prospect.email && prospect.email.trim())}
                onResolved={(ok) => {
                  // Une recherche manuelle réussie prouve que Fireflies est
                  // joignable — efface tout statut d'erreur automatique
                  // resté affiché à tort (§5 : ne pas laisser "indisponible"
                  // affiché alors qu'une recherche manuelle fonctionne).
                  if (ok) setFirefliesStatus("done");
                }}
              />
              {/* Statut discret de la synchro automatique déclenchée à
                  l'ouverture — jamais de spinner bloquant, jamais au centre
                  de la fiche (§11). Distingue une vraie panne de connexion
                  (§7) d'un échec transitoire qui ne remet pas en cause les
                  données déjà affichées (§6). */}
              {firefliesStatus === "syncing" && <p className="text-xs text-muted-foreground">Mise à jour des échanges…</p>}
              {firefliesStatus === "done" && <p className="text-xs text-muted-foreground">Échanges à jour</p>}
              {firefliesStatus === "not_connected" && (
                <p className="text-xs text-muted-foreground">Connexion Fireflies à réactiver (Paramètres &gt; Connexions).</p>
              )}
              {firefliesStatus === "error" && (
                <p className="text-xs text-muted-foreground">
                  {firefliesErrorMessage?.includes("migration")
                    ? firefliesErrorMessage
                    : "La dernière mise à jour automatique a échoué. Les données existantes restent disponibles."}{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => {
                      syncedProspectIdRef.current = null;
                      setFirefliesStatus("syncing");
                      autoSyncFirefliesForProspect(prospect.id, { force: true }).then((r) => {
                        setFirefliesErrorMessage("message" in r ? r.message : null);
                        setFirefliesStatus(r.status === "error" ? "error" : r.status === "skipped_not_connected" ? "not_connected" : "done");
                        if (r.status === "done" && (r.newCount > 0 || r.updatedCount > 0)) setHistoryReloadTick((t) => t + 1);
                      });
                    }}
                  >
                    Réessayer
                  </button>
                </p>
              )}
              <HistorySection
                prospectId={prospect.id}
                prospectEmail={prospect.email}
                templateContext={{
                  prenom: prospect.first_name,
                  nom: prospect.last_name,
                  entreprise: prospect.company,
                }}
                deals={linkedDeals.map((d) => ({ id: d.id, name: d.name }))}
                activities={activities}
                nextAction={
                  nextTask
                    ? { id: nextTask.id, title: nextTask.title, dueDate: nextTask.due_date }
                    : null
                }
                reloadSignal={historyReloadTick}
              />
            </TabsContent>

            <TabsContent value="affaires" className="pt-4">
              <p className="mb-2 text-sm font-medium">
                Affaires liées ({linkedDeals.length})
              </p>
              {prospect.converted_at && (
                <p className="mb-3 text-xs text-muted-foreground">
                  Prospect converti en affaire le{" "}
                  {new Date(prospect.converted_at).toLocaleDateString("fr-FR", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                  .
                </p>
              )}
              {linkedDeals.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune affaire liée.</p>
              ) : (
                <ul className="space-y-1.5">
                  {linkedDeals.map((deal) => (
                    <li key={deal.id}>
                      <button
                        type="button"
                        onClick={() => openDeal(deal)}
                        className="flex w-full items-center justify-between rounded-md border border-border px-3 py-2 text-left text-sm hover:bg-accent-orange/5"
                      >
                        <span>{deal.name}</span>
                        <span className="flex items-center gap-2">
                          <Badge variant="secondary">
                            {deal.current_phase === "sales" ? "Vente" : dealStatusLabel[deal.status] ?? deal.status}
                          </Badge>
                          <ExternalLink className="size-3.5 text-muted-foreground" />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            <TabsContent value="taches" className="pt-4">
              {loading ? (
                <p className="text-sm text-muted-foreground">Chargement...</p>
              ) : (
                <TasksPanel
                  tasks={tasks}
                  profiles={profiles}
                  prospectId={prospect.id}
                  onChanged={() => refetch()}
                />
              )}
            </TabsContent>
          </Tabs>
        </div>

        <div className="flex justify-end border-t border-border px-4 py-3">
          <EntityActionsMenu
            deleteTitle={`Supprimer le prospect « ${prospect.first_name} ${prospect.last_name} » ?`}
            isArchived={prospect.is_archived ?? false}
            archiveLabel="Archiver le prospect"
            unarchiveLabel="Désarchiver le prospect"
            onArchive={handleArchive}
            onDelete={handleDelete}
            deleteDisabledReason={
              linkedDeals.length > 0
                ? "Impossible de supprimer : des affaires sont liées"
                : undefined
            }
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
