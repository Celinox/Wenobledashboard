import Link from "next/link";
import { TrendingUp, X } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import {
  getProfiles,
  getCurrentProfileId,
  getProspects,
  getTasksByDealIds,
} from "@/lib/crm/queries";
import { getNextTaskForDeal, groupTasksByDeal } from "@/lib/crm/deal-attention";
import { getSalesPipeline, getSalesDealsByStageIds } from "@/lib/sales/queries";
import { EmptyState } from "@/components/crm/empty-state";
import { SalesKanbanBoard } from "./_components/sales-kanban-board";
import { SalesOwnerFilter } from "@/components/crm/sales-owner-filter";

export default async function VentesPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string; owner?: string; deal?: string }>;
}) {
  const { stage: stageFilter, owner: ownerFilter, deal: openDealId } = await searchParams;
  const { supabase, workspace } = await requireActiveWorkspace();
  const pipeline = await getSalesPipeline(supabase, workspace.id);

  if (!pipeline) {
    return (
      <div className="p-8">
        <EmptyState
          icon={TrendingUp}
          title="Le Pipeline Vente n'est pas encore configuré"
          description="La migration de base de données correspondante doit d'abord être appliquée."
        />
      </div>
    );
  }

  const [deals, profiles, currentProfileId, prospects] = await Promise.all([
    getSalesDealsByStageIds(supabase, pipeline.stages.map((s) => s.id)),
    getProfiles(supabase, workspace.id),
    getCurrentProfileId(supabase),
    getProspects(supabase, workspace.id),
  ]);

  const prospectOptions = prospects.map((p) => ({
    id: p.id,
    first_name: p.first_name,
    last_name: p.last_name,
    company: p.company,
  }));

  // Les affaires clôturées (gagnées/perdues) ne restent jamais affichées sur
  // le Kanban Vente actif — colonnes Gagné/Perdu retirées de la vue active,
  // elles ne vivent plus que dans l'onglet Historique.
  const openDeals = deals.filter((d) => d.sales_status === "open");

  // Filtre "Responsable" partagé avec Statistiques/Historique (§14) — filtré
  // côté serveur, jamais mélangé avec les prospects encore en CRM (§13) :
  // `deals` provient déjà exclusivement des étapes du Pipeline Vente verrouillé.
  const filteredDeals = ownerFilter ? openDeals.filter((d) => d.owner?.id === ownerFilter) : openDeals;

  const tasks = await getTasksByDealIds(supabase, filteredDeals.map((d) => d.id));
  const tasksByDeal = groupTasksByDeal(tasks);
  const nextTaskByDeal: Record<string, { title: string; due_date: string | null }> = {};
  for (const deal of filteredDeals) {
    const next = getNextTaskForDeal(tasksByDeal[deal.id] ?? []);
    if (next) nextTaskByDeal[deal.id] = { title: next.title, due_date: next.due_date };
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-8 py-4">
        <div>
          <h1 className="font-heading text-lg font-semibold">Pipeline Vente</h1>
          <p className="text-sm text-muted-foreground">
            Étapes verrouillées : R1, R2, R3 (optionnel), en attente de réponse, gagné, perdu.
          </p>
        </div>
        <SalesOwnerFilter profiles={profiles} />
      </div>

      {stageFilter && (
        <div className="mx-8 mb-3 flex items-center justify-between rounded-md bg-accent-purple/10 px-3 py-2 text-sm">
          <span>
            Filtré sur l&apos;étape <strong>{stageFilter}</strong>
          </span>
          <Link
            href="/ventes"
            className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" />
            Réinitialiser
          </Link>
        </div>
      )}

      <div className="flex-1 overflow-x-auto px-8 pb-8">
        <SalesKanbanBoard
          stages={pipeline.stages}
          deals={filteredDeals}
          profiles={profiles}
          currentProfileId={currentProfileId}
          highlightStageName={stageFilter}
          prospects={prospectOptions}
          nextTaskByDeal={nextTaskByDeal}
          openDealId={openDealId ?? null}
        />
      </div>
    </div>
  );
}
