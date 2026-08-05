"use client";

import { useCallback, useEffect, useState } from "react";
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
import type { Activity, Note, Comment, Task, DealStageTransition } from "@/lib/crm/types";
import { LOSS_REASON_LABELS } from "@/lib/crm/types";
import { getTransitionsForDeal } from "@/lib/sales/queries";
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
import { getDealsSummaryForProspect } from "@/lib/crm/queries";

type ProspectOption = {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
};
type StageOption = { id: string; name: string; is_locked?: boolean };

const statusLabel: Record<string, string> = {
  open: "En cours",
  won: "Gagnée",
  lost: "Perdue",
};

const STAGE_ACCENT: Record<string, string> = {
  Gagné: "text-emerald-700",
  Perdu: "text-accent-orange",
};

function formatDateTime(date: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

export function DealDetailSheet({
  deal,
  open,
  onOpenChange,
  prospects,
  onProspectCreated,
  profiles,
  currentProfileId,
  stages,
}: {
  deal: DealWithRelations | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prospects: ProspectOption[];
  onProspectCreated: (prospect: ProspectOption) => void;
  profiles: ProfileRow[];
  currentProfileId: string | null;
  stages: StageOption[];
}) {
  const router = useRouter();

  const [activities, setActivities] = useState<Activity[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [transitions, setTransitions] = useState<DealStageTransition[]>([]);
  const [prospectDeals, setProspectDeals] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmWinOpen, setConfirmWinOpen] = useState(false);
  const [lostDialogOpen, setLostDialogOpen] = useState(false);
  const [reopenDialogOpen, setReopenDialogOpen] = useState(false);
  const [transferring, setTransferring] = useState(false);

  const refetch = useCallback(
    (showLoading = false) => {
      if (!deal) return;
      if (showLoading) setLoading(true);
      const supabase = createClient();

      Promise.all([
        supabase
          .from("activities")
          .select("id, entity_type, entity_id, type, payload, created_at, actor:profiles(id, full_name, email)")
          .eq("entity_type", "deal")
          .eq("entity_id", deal.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("notes")
          .select("id, entity_type, entity_id, content, pinned, created_at, updated_at, author:profiles(id, full_name, email)")
          .eq("entity_type", "deal")
          .eq("entity_id", deal.id)
          .order("pinned", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("comments")
          .select("id, entity_type, entity_id, content, mentioned_user_ids, created_at, updated_at, author:profiles(id, full_name, email)")
          .eq("entity_type", "deal")
          .eq("entity_id", deal.id)
          .order("created_at", { ascending: true }),
        supabase
          .from("tasks")
          .select(
            "id, title, description, type, status, priority, due_date, due_time, reminder, deal_id, prospect_id, created_at, completed_at, assignee:profiles!tasks_assignee_id_fkey(id, full_name, email), deal:deals(id, name), prospect:prospects(id, first_name, last_name)"
          )
          .eq("deal_id", deal.id)
          .order("due_date", { ascending: true, nullsFirst: false }),
        getTransitionsForDeal(supabase, deal.id),
      ]).then(([activitiesRes, notesRes, commentsRes, tasksRes, transitionsRes]) => {
        setActivities((activitiesRes.data as unknown as Activity[]) ?? []);
        setNotes((notesRes.data as unknown as Note[]) ?? []);
        setComments((commentsRes.data as unknown as Comment[]) ?? []);
        setTasks((tasksRes.data as unknown as Task[]) ?? []);
        setTransitions(transitionsRes);
        setLoading(false);
      });
    },
    [deal]
  );

  useEffect(() => {
    if (!open || !deal) return;
    refetch(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, deal?.id]);

  useEffect(() => {
    if (!open || !deal?.prospect?.id) return;
    const supabase = createClient();
    getDealsSummaryForProspect(supabase, deal.prospect.id).then(setProspectDeals);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, deal?.prospect?.id]);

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
    toast.success("Affaire gagnée dans le CRM. Elle a été transférée dans Vente, étape R1.", {
      action: { label: "Ouvrir dans Vente", onClick: () => router.push("/ventes") },
    });
    router.refresh();
  }

  const ownerName = deal.owner?.full_name || deal.owner?.email || "?";
  // Dans une pipeline verrouillée (Ventes), le statut est piloté par l'étape
  // (Gagné/Perdu) via le Kanban ou le transfert — jamais par ce raccourci, pour ne
  // pas contourner la confirmation statistique et le motif de perte obligatoires.
  const isInLockedStage = stages.find((s) => s.id === deal.stage_id)?.is_locked ?? false;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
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
              {deal.current_phase === "sales" && (
                <div className="mt-2 rounded-md bg-emerald-600/10 p-2 text-sm">
                  <p className="font-medium">Affaire clôturée — Gagnée (transférée vers Vente)</p>
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto px-0 text-emerald-700"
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
                  <Button variant="ghost" size="icon" title="Marquer comme gagnée" onClick={() => setConfirmWinOpen(true)} disabled={transferring}>
                    <CheckCircle2 className="size-4 text-emerald-600" />
                  </Button>
                  <Button variant="ghost" size="icon" title="Marquer comme perdue" onClick={() => setLostDialogOpen(true)}>
                    <XCircle className="size-4 text-muted-foreground" />
                  </Button>
                </>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2">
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
          <Tabs defaultValue="apercu">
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
                      {note.content}
                    </p>
                  ))}
                </div>
              )}
              <DealForm
                action={updateDeal}
                dealId={deal.id}
                prospects={prospects}
                onProspectCreated={onProspectCreated}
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

            <TabsContent value="historique" className="space-y-6 pt-4">
              {loading ? (
                <p className="text-sm text-muted-foreground">Chargement...</p>
              ) : (
                <>
                  <div>
                    <p className="mb-2 text-sm font-medium">Historique des étapes</p>
                    {transitions.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Aucun déplacement enregistré.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {transitions.map((t) => (
                          <li
                            key={t.id}
                            className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
                          >
                            <span>
                              <span className="text-muted-foreground">
                                {t.from_stage?.name ?? "—"} →
                              </span>{" "}
                              <span
                                className={`font-medium ${STAGE_ACCENT[t.to_stage?.name ?? ""] ?? ""}`}
                              >
                                {t.to_stage?.name}
                              </span>
                              <span className="ml-2 text-xs text-muted-foreground">
                                {formatDateTime(t.occurred_at)}
                                {t.actor ? ` · ${t.actor.full_name || t.actor.email}` : ""}
                              </span>
                            </span>
                            <Badge
                              variant={t.included_in_stats ? "secondary" : "outline"}
                              className="text-[10px]"
                            >
                              {t.included_in_stats ? "Comptabilisé" : "Hors stats"}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="mb-2 text-sm font-medium">Notes internes</p>
                    <NotesPanel
                      entityType="deal"
                      entityId={deal.id}
                      notes={notes}
                      onChanged={() => refetch()}
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-sm font-medium">Commentaires</p>
                    <CommentsPanel
                      entityType="deal"
                      entityId={deal.id}
                      comments={comments}
                      profiles={profiles}
                      onChanged={() => refetch()}
                    />
                  </div>
                  {deal.prospect && (
                    <div>
                      <p className="mb-2 text-sm font-medium">
                        Historique des échanges avec {deal.prospect.first_name}{" "}
                        {deal.prospect.last_name}
                      </p>
                      <HistorySection
                        prospectId={deal.prospect.id}
                        deals={prospectDeals}
                        currentDealId={deal.id}
                        activities={activities}
                        nextAction={
                          nextTask
                            ? { title: nextTask.title, dueDate: nextTask.due_date }
                            : null
                        }
                      />
                    </div>
                  )}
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
            <AlertDialogTitle>Marquer « {deal.name} » comme gagnée ?</AlertDialogTitle>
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
    </Sheet>
  );
}
