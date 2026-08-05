import { Briefcase, LayoutDashboard } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import {
  getPipelinesWithStages,
  getDealsByStageIds,
  getProfiles,
  getProspects,
  getCurrentProfileId,
  getTasksByDealIds,
} from "@/lib/crm/queries";
import { getNextTaskForDeal, groupTasksByDeal } from "@/lib/crm/deal-attention";
import { EmptyState } from "@/components/crm/empty-state";
import { PipelineSwitcher } from "./_components/pipeline-switcher";
import { ManageStagesDialog } from "./_components/manage-stages-dialog";
import { ImportDealsDialog } from "./_components/import-deals-dialog";
import { KanbanBoard } from "./_components/kanban-board";

export default async function AffairesPage({
  searchParams,
}: {
  searchParams: Promise<{ pipeline?: string }>;
}) {
  const { pipeline: pipelineParam } = await searchParams;
  const { supabase, workspace } = await requireActiveWorkspace();
  const allPipelines = await getPipelinesWithStages(supabase, workspace.id);
  const pipelines = allPipelines.filter((p) => !p.is_locked);

  if (pipelines.length === 0) {
    return (
      <div className="p-8">
        <EmptyState
          icon={LayoutDashboard}
          title="Aucun pipeline pour l'instant"
          description="Crée ton premier pipeline commercial pour commencer à suivre tes affaires."
          action={<PipelineSwitcher pipelines={[]} activePipelineId={null} />}
        />
      </div>
    );
  }

  const activePipeline =
    pipelines.find((p) => p.id === pipelineParam) ?? pipelines[0];
  const stages = [...activePipeline.pipeline_stages].sort(
    (a, b) => a.position - b.position
  );

  const [dealsRaw, profiles, prospects, currentProfileId] = await Promise.all([
    getDealsByStageIds(supabase, stages.map((s) => s.id)),
    getProfiles(supabase, workspace.id),
    getProspects(supabase, workspace.id),
    getCurrentProfileId(supabase),
  ]);
  // Les affaires perdues dans le CRM (crm_status="lost") ne restent jamais
  // affichées dans le pipeline actif — elles vivent désormais uniquement
  // dans l'onglet Historique (§1/§9 du parcours de clôture).
  const deals = dealsRaw.filter((d) => d.crm_status !== "lost");

  const tasks = await getTasksByDealIds(supabase, deals.map((d) => d.id));
  const tasksByDeal = groupTasksByDeal(tasks);
  const nextTaskByDeal: Record<string, { title: string; due_date: string | null }> = {};
  for (const deal of deals) {
    const next = getNextTaskForDeal(tasksByDeal[deal.id] ?? []);
    if (next) nextTaskByDeal[deal.id] = { title: next.title, due_date: next.due_date };
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-8 py-4">
        <PipelineSwitcher
          pipelines={pipelines.map((p) => ({ id: p.id, name: p.name }))}
          activePipelineId={activePipeline.id}
        />
        <div className="flex items-center gap-2">
          <ImportDealsDialog pipelineId={activePipeline.id} stages={stages} />
          <ManageStagesDialog pipelineId={activePipeline.id} stages={stages} />
        </div>
      </div>

      <div className="flex-1 overflow-x-auto px-8 pb-8">
        {stages.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title="Aucune étape dans ce pipeline"
            description="Ajoute des étapes via « Gérer les étapes » pour organiser tes affaires."
          />
        ) : (
          <KanbanBoard
            stages={stages}
            deals={deals}
            prospects={prospects}
            profiles={profiles}
            currentProfileId={currentProfileId}
            nextTaskByDeal={nextTaskByDeal}
          />
        )}
      </div>
    </div>
  );
}
