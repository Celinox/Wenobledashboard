"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, XCircle } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { createClient } from "@/lib/supabase/client";
import type { DealWithRelations, ProfileRow } from "@/lib/crm/queries";
import type { Activity, Note, Comment, Task } from "@/lib/crm/types";
import { LOSS_REASON_LABELS } from "@/lib/crm/types";
import { updateDeal, deleteDeal, archiveDeal, duplicateDeal } from "../actions";
import { transferDealToSales } from "@/lib/crm/deal-lifecycle";
import { DealForm } from "./deal-form";
import { NotesPanel } from "@/components/crm/notes-panel";
import { CommentsPanel } from "@/components/crm/comments-panel";
import { TasksPanel } from "@/components/crm/tasks-panel";
import { QuickFollowUpButton } from "@/components/crm/quick-follow-up-button";
import { PipelineTransferControl } from "@/components/crm/pipeline-transfer-control";
import { EntityActionsMenu } from "@/components/crm/entity-actions-menu";
import { HistorySection } from "@/components/crm/history/history-section";
import { MarkCrmLostDialog } from "@/components/crm/mark-crm-lost-dialog";
import { ReopenCrmDealDialog } from "@/components/crm/reopen-crm-deal-dialog";
import { MarkSalesWonDialog } from "@/components/crm/mark-sales-won-dialog";
import { MarkSalesLostDialog } from "@/components/crm/mark-sales-lost-dialog";
import { getDealsSummaryForProspect } from "@/lib/crm/queries";
import { FirefliesSearchButton } from "../../prospects/_components/fireflies-search-button";
import { autoSyncFirefliesForProspect } from "@/lib/crm/fireflies-search";
import { getNotePreviewText } from "@/lib/crm/rich-text";

type StageOption = { id: string; name: string; is_locked?: boolean };

const statusLabel: Record<string, string> = {
  open: "En cours",
  won: "Gagnée",
  lost: "Perdue",
};

export function DealDetailSheet({
  deal,
  open,
  onOpenChange,
  profiles,
  currentProfileId,
  stages,
}: {
  deal: DealWithRelations | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profiles: ProfileRow[];
  currentProfileId: string | null;
  stages: StageOption[];
}) {
  const router = useRouter();

  const [activities, setActivities] = useState<Activity[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [prospectDeals, setProspectDeals] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("apercu");
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [confirmWinOpen, setConfirmWinOpen] = useState(false);
  const [lostDialogOpen, setLostDialogOpen] = useState(false);
  const [reopenDialogOpen, setReopenDialogOpen] = useState(false);
  const [salesWonOpen, setSalesWonOpen] = useState(false);
  const [salesLostOpen, setSalesLostOpen] = useState(false);
  const [transferring, setTransferring] = useState(false);
  // Synchro Fireflies — même service que la fiche Prospect (§ le lien
  // Affaire → Prospect est obligatoire en base, deals.prospect_id NOT NULL,
  // donc l'auto-sync d'une affaire est simplement celle de son prospect :
  // pas besoin d'un second service, juste du même appel avec cet id).
  const [firefliesStatus, setFirefliesStatus] = useState<
    "idle" | "syncing" | "done" | "error" | "not_connected" | "no_email"
  >("idle");
  const [firefliesErrorMessage, setFirefliesErrorMessage] = useState<string | null>(null);
  const syncedProspectIdRef = useRef<string | null>(null);

  // Chargement en deux temps (§29 optimisation) : l'onglet "Aperçu" (actif
  // par défaut) n'a besoin que des notes (bandeau épinglé) et des tâches
  // (prochaine action) — activités, commentaires et le résumé des affaires
  // du prospect ne sont chargés qu'à l'ouverture réelle de l'onglet
  // "Historique", pour ne pas payer ce coût à chaque ouverture de fiche.
  const refetchCore = useCallback(
    (showLoading = false) => {
      if (!deal) return;
      if (showLoading) setLoading(true);
      const supabase = createClient();

      Promise.all([
        supabase
          .from("notes")
          .select("id, entity_type, entity_id, content, pinned, created_at, updated_at, author:profiles(id, full_name, email)")
          .eq("entity_type", "deal")
          .eq("entity_id", deal.id)
          .order("pinned", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("tasks")
          .select(
            "id, title, description, type, status, priority, due_date, due_time, reminder, deal_id, prospect_id, created_at, completed_at, assignee:profiles!tasks_assignee_id_fkey(id, full_name, email), deal:deals(id, name), prospect:prospects(id, first_name, last_name)"
          )
          .eq("deal_id", deal.id)
          .order("due_date", { ascending: true, nullsFirst: false }),
      ]).then(([notesRes, tasksRes]) => {
        setNotes((notesRes.data as unknown as Note[]) ?? []);
        setTasks((tasksRes.data as unknown as Task[]) ?? []);
        setLoading(false);
      });
    },
    [deal]
  );

  const refetchHistory = useCallback(
    (showLoading = false) => {
      if (!deal) return;
      if (showLoading) setHistoryLoading(true);
      const supabase = createClient();

      Promise.all([
        supabase
          .from("activities")
          .select("id, entity_type, entity_id, type, payload, created_at, actor:profiles(id, full_name, email)")
          .eq("entity_type", "deal")
          .eq("entity_id", deal.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("comments")
          .select("id, entity_type, entity_id, content, mentioned_user_ids, created_at, updated_at, author:profiles(id, full_name, email)")
          .eq("entity_type", "deal")
          .eq("entity_id", deal.id)
          .order("created_at", { ascending: true }),
        deal.prospect?.id
          ? getDealsSummaryForProspect(supabase, deal.prospect.id)
          : Promise.resolve([]),
      ]).then(([activitiesRes, commentsRes, dealsSummary]) => {
        setActivities((activitiesRes.data as unknown as Activity[]) ?? []);
        setComments((commentsRes.data as unknown as Comment[]) ?? []);
        setProspectDeals(dealsSummary);
        setHistoryLoading(false);
        setHistoryLoaded(true);
      });
    },
    [deal]
  );

  const refetch = useCallback(
    (showLoading = false) => {
      refetchCore(showLoading);
      if (historyLoaded) refetchHistory(showLoading);
    },
    [refetchCore, refetchHistory, historyLoaded]
  );

  useEffect(() => {
    if (!open || !deal) return;
    setActiveTab("apercu");
    setHistoryLoaded(false);
    refetchCore(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, deal?.id]);

  useEffect(() => {
    if (!open || !deal?.prospect) return;
    const prospectId = deal.prospect.id;
    // Ouverture réelle de la fiche uniquement, une seule fois par prospect —
    // même garde-fou que la fiche Prospect (jamais au survol/prefetch/
    // changement d'onglet interne, jamais deux fois en Strict Mode).
    if (syncedProspectIdRef.current === prospectId) return;
    syncedProspectIdRef.current = prospectId;

    setFirefliesStatus("syncing");
    autoSyncFirefliesForProspect(prospectId).then((result) => {
      if (result.status === "skipped_fresh" || result.status === "done") {
        setFirefliesStatus("done");
        if (result.status === "done" && (result.newCount > 0 || result.updatedCount > 0) && historyLoaded) {
          refetchHistory();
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
  }, [open, deal?.prospect?.id]);

  function handleTabChange(tab: string) {
    setActiveTab(tab);
    if (tab === "historique" && !historyLoaded) refetchHistory(true);
  }

  if (!deal) return null;

  const pinnedNotes = notes.filter((n) => n.pinned);
  const nextTask = tasks.find((t) => t.status !== "done" && t.status !== "cancelled");

  async function handleDelete() {
    const fd = new FormData();
    fd.set("id", deal!.id);
    const result = await deleteDeal(fd);
    if (result?.error) return { error: result.error };
    toast.success("Affaire supprimée");
    router.refresh();
    onOpenChange(false);
  }

  async function handleArchive(archived: boolean) {
    const fd = new FormData();
    fd.set("id", deal!.id);
    fd.set("archived", String(archived));
    const result = await archiveDeal(fd);
    if (result?.error) return { error: result.error };
    router.refresh();
  }

  async function handleDuplicate() {
    const fd = new FormData();
    fd.set("id", deal!.id);
    const result = await duplicateDeal(fd);
    if (result?.error) return { error: result.error };
    router.refresh();
  }

  // Passage CRM gagné (§3) : transfert atomique vers Vente R1. Le toast de
  // succès propose "Ouvrir dans Vente" — jamais de succès partiel affiché,
  // transferDealToSales() est une transaction serveur unique.
  async function handleConfirmWin() {
    setTransferring(true);
    const result = await transferDealToSales(deal!.id);
    setTransferring(false);
    setConfirmWinOpen(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    if ("alreadyTransferred" in result) {
      toast.info("Cette affaire est déjà présente dans Vente.", {
        action: { label: "Ouvrir dans Vente", onClick: () => router.push("/ventes") },
      });
      router.refresh();
      return;
    }
    toast.success("Affaire transférée dans Vente, étape R1.", {
      action: { label: "Ouvrir dans Vente", onClick: () => router.push("/ventes") },
    });
    router.refresh();
  }

  const ownerName = deal.owner?.full_name || deal.owner?.email || "?";
  // Dans une pipeline verrouillée (Ventes), le statut est piloté par l'étape
  // (Gagné/Perdu) via le Kanban ou le transfert — jamais par ce raccourci, pour ne
  // pas contourner la confirmation statistique et le motif de perte obligatoires.
  const isInLockedStage = stages.find((s) => s.id === deal.stage_id)?.is_locked ?? false;
  const salesWonStageId = stages.find((s) => s.is_locked && s.name === "Gagné")?.id ?? null;
  const salesLostStageId = stages.find((s) => s.is_locked && s.name === "Perdu")?.id ?? null;
  const isOpenSalesDeal = deal.current_phase === "sales" && deal.sales_status === "open";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl lg:max-w-4xl">
        <SheetHeader>
          <div className="flex items-start justify-between gap-2">
            <div>
              <SheetTitle className="text-xl">{deal.name}</SheetTitle>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <Badge variant="secondary">{statusLabel[deal.status]}</Badge>
                {deal.amount != null && (
                  <span>
                    {new Intl.NumberFormat("fr-FR", {
                      style: "currency",
                      currency: deal.currency ?? "EUR",
                      maximumFractionDigits: 0,
                    }).format(deal.amount)}
                  </span>
                )}
                <span>Responsable : {ownerName}</span>
                {deal.source && <span>· Source : {deal.source}</span>}
              </div>
              {/* Bandeau de clôture CRM (§18) : perdue (motif conservé) ou
                  gagnée-transférée vers Vente — jamais confondu avec un gain
                  Vente réel (§16). */}
              {deal.crm_status === "lost" && deal.crm_loss_reason && (
                <div className="mt-2 rounded-md bg-accent-orange/10 p-2 text-sm">
                  <p className="font-medium">Affaire clôturée — Perdue</p>
                  <p>
                    <span className="font-medium">Motif :</span> {LOSS_REASON_LABELS[deal.crm_loss_reason]}
                  </p>
                  {deal.crm_loss_comment && (
                    <p className="mt-1 text-muted-foreground">{deal.crm_loss_comment}</p>
                  )}
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto px-0 text-accent-orange"
                    onClick={() => setReopenDialogOpen(true)}
                  >
                    Rouvrir dans le CRM
                  </Button>
                </div>
              )}
              {/* Une affaire transférée dans Vente est active dans le cycle
                  commercial, pas clôturée : jamais de vocabulaire "gagnée"
                  ni d'encart de fin ici. */}
              {deal.current_phase === "sales" && (
                <div className="mt-2 rounded-md bg-accent-purple/10 p-2 text-sm">
                  <p className="font-medium">Affaire transférée dans Vente</p>
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto px-0 text-accent-purple"
                    onClick={() => router.push("/ventes")}
                  >
                    Ouvrir dans Vente
                  </Button>
                </div>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {deal.crm_status === "open" && deal.current_phase === "crm" && !isInLockedStage && (
                <>
                  <Button variant="ghost" size="icon" title="Transférer vers Vente (R1 posé)" onClick={() => setConfirmWinOpen(true)} disabled={transferring}>
                    <CheckCircle2 className="size-4 text-emerald-600" />
                  </Button>
                  <Button variant="ghost" size="icon" title="Marquer comme perdue" onClick={() => setLostDialogOpen(true)}>
                    <XCircle className="size-4 text-muted-foreground" />
                  </Button>
                </>
              )}
              {isOpenSalesDeal && (
                <>
                  <Button variant="ghost" size="icon" title="Marquer comme gagnée" onClick={() => setSalesWonOpen(true)}>
                    <CheckCircle2 className="size-4 text-emerald-600" />
                  </Button>
                  <Button variant="ghost" size="icon" title="Marquer comme perdue" onClick={() => setSalesLostOpen(true)}>
                    <XCircle className="size-4 text-muted-foreground" />
                  </Button>
                </>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {deal.prospect && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push(`/crm/prospects?prospect=${deal.prospect!.id}`)}
              >
                Ouvrir le prospect
              </Button>
            )}
            <QuickFollowUpButton
              title={`Relancer ${deal.prospect ? deal.prospect.first_name + " " + deal.prospect.last_name : deal.name}`}
              assigneeId={deal.owner?.id ?? currentProfileId ?? ""}
              dealId={deal.id}
              onCreated={() => refetch()}
            />
            <PipelineTransferControl
              dealId={deal.id}
              dealName={deal.name}
              dealSource={deal.source}
              currentStageId={deal.stage_id}
              onMoved={() => {
                router.refresh();
                onOpenChange(false);
              }}
            />
          </div>
        </SheetHeader>

        <div className="px-4 pb-6">
          <Tabs value={activeTab} onValueChange={handleTabChange}>
            <TabsList>
              <TabsTrigger value="apercu">Aperçu</TabsTrigger>
              <TabsTrigger value="historique">Historique</TabsTrigger>
              <TabsTrigger value="taches">Tâches</TabsTrigger>
            </TabsList>

            <TabsContent value="apercu" className="space-y-4 pt-4">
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
              <DealForm
                action={updateDeal}
                dealId={deal.id}
                prospectLabel={deal.prospect ? `${deal.prospect.first_name} ${deal.prospect.last_name}` : undefined}
                profiles={profiles}
                currentProfileId={currentProfileId}
                stages={stages}
                submitLabel="Enregistrer"
                onSuccess={() => refetch()}
                defaultValues={{
                  name: deal.name,
                  prospectId: deal.prospect?.id,
                  ownerId: deal.owner?.id,
                  stageId: deal.stage_id,
                  amount: deal.amount,
                  currency: deal.currency,
                  probability: deal.probability,
                  priority: deal.priority,
                  source: deal.source,
                  estimatedCloseDate: deal.estimated_close_date,
                  status: deal.status,
                  note: deal.note,
                }}
              />
            </TabsContent>

            <TabsContent value="historique" className="space-y-4 pt-4">
              {historyLoading || !historyLoaded ? (
                <p className="text-sm text-muted-foreground">Chargement...</p>
              ) : (
                <>
                  {/* Timeline unifiée (§18) : notes, commentaires, activité CRM,
                      e-mails et réunions Fireflies dans un seul flux
                      chronologique — ces deux panneaux ne servent plus qu'à
                      composer une nouvelle note/commentaire. */}
                  <div className="space-y-3 rounded-md border border-border p-3">
                    <NotesPanel
                      entityType="deal"
                      entityId={deal.id}
                      notes={notes}
                      onChanged={() => refetch()}
                      showList={false}
                    />
                    <CommentsPanel
                      entityType="deal"
                      entityId={deal.id}
                      comments={comments}
                      profiles={profiles}
                      onChanged={() => refetch()}
                      showList={false}
                    />
                  </div>
                  {deal.prospect && (
                    <div className="flex flex-wrap items-center gap-2">
                      <FirefliesSearchButton
                        prospectId={deal.prospect.id}
                        hasEmail={Boolean(deal.prospect.email)}
                        onResolved={(ok) => {
                          setFirefliesErrorMessage(null);
                          if (ok) setFirefliesStatus("done");
                        }}
                      />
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
                              if (!deal.prospect) return;
                              syncedProspectIdRef.current = null;
                              setFirefliesStatus("syncing");
                              autoSyncFirefliesForProspect(deal.prospect.id, { force: true }).then((r) => {
                                setFirefliesErrorMessage("message" in r ? r.message : null);
                                setFirefliesStatus(r.status === "error" ? "error" : r.status === "skipped_not_connected" ? "not_connected" : "done");
                                if (r.status === "done" && (r.newCount > 0 || r.updatedCount > 0)) refetchHistory();
                              });
                            }}
                          >
                            Réessayer
                          </button>
                        </p>
                      )}
                    </div>
                  )}
                  <HistorySection
                    prospectId={deal.prospect?.id}
                    prospectEmail={deal.prospect?.email}
                    templateContext={{
                      prenom: deal.prospect?.first_name,
                      nom: deal.prospect?.last_name,
                      entreprise: deal.prospect?.company,
                      affaire: deal.name,
                      montant: deal.amount != null ? String(deal.amount) : null,
                      responsable: ownerName,
                      etape: stages.find((s) => s.id === deal.stage_id)?.name ?? null,
                    }}
                    deals={prospectDeals}
                    currentDealId={deal.id}
                    activities={activities}
                    notes={notes}
                    comments={comments}
                    nextAction={
                      nextTask
                        ? { id: nextTask.id, title: nextTask.title, dueDate: nextTask.due_date }
                        : null
                    }
                    onEntityChanged={() => refetch()}
                  />
                </>
              )}
            </TabsContent>

            <TabsContent value="taches" className="pt-4">
              {loading ? (
                <p className="text-sm text-muted-foreground">Chargement...</p>
              ) : (
                <TasksPanel
                  tasks={tasks}
                  profiles={profiles}
                  dealId={deal.id}
                  onChanged={() => refetch()}
                />
              )}
            </TabsContent>
          </Tabs>
        </div>

        <div className="flex justify-end border-t border-border px-4 py-3">
          <EntityActionsMenu
            deleteTitle={`Supprimer l'affaire « ${deal.name} » ?`}
            isArchived={deal.is_archived ?? false}
            archiveLabel="Archiver l'affaire"
            unarchiveLabel="Désarchiver l'affaire"
            duplicateLabel="Dupliquer l'affaire"
            onArchive={handleArchive}
            onDuplicate={handleDuplicate}
            onDelete={handleDelete}
          />
        </div>
      </SheetContent>

      <AlertDialog open={confirmWinOpen} onOpenChange={setConfirmWinOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Transférer « {deal.name} » dans Vente ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action transférera l&apos;affaire dans Vente en R1. Elle quittera le pipeline CRM
              actif ; l&apos;historique, les tâches et les échanges restent liés à la même affaire.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={transferring}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmWin} disabled={transferring}>
              Confirmer le transfert
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <MarkCrmLostDialog
        dealId={deal.id}
        open={lostDialogOpen}
        onOpenChange={setLostDialogOpen}
        onDone={() => router.refresh()}
      />

      <ReopenCrmDealDialog
        dealId={deal.id}
        open={reopenDialogOpen}
        onOpenChange={setReopenDialogOpen}
        onDone={() => router.refresh()}
      />

      <MarkSalesWonDialog
        dealId={deal.id}
        dealName={deal.name}
        wonStageId={salesWonStageId}
        open={salesWonOpen}
        onOpenChange={setSalesWonOpen}
        onDone={() => router.refresh()}
      />

      <MarkSalesLostDialog
        dealId={deal.id}
        lostStageId={salesLostStageId}
        open={salesLostOpen}
        onOpenChange={setSalesLostOpen}
        onDone={() => router.refresh()}
      />
    </Sheet>
  );
}
