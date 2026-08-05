import Link from "next/link";
import { Target } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getAllDeals } from "@/lib/crm/queries";
import { getSalesPipeline } from "@/lib/sales/queries";
import { getActiveObjective } from "@/lib/sales/objectives";
import {
  countOpenInStage,
  findStageId,
  signedOneShotRevenueForYear,
  recurringTotals,
  computeObjectiveProgress,
} from "@/lib/sales/definitions";
import { ObjectiveConfigDialog } from "@/components/crm/objective-config-dialog";
import { RevenueProgressBar } from "@/components/crm/revenue-progress-bar";
import { EmptyState } from "@/components/crm/empty-state";

const CURRENT_YEAR = 2026;

function formatAmount(amount: number) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function IndicatorCard({
  title,
  value,
  sub,
  href,
}: {
  title: string;
  value: string;
  sub?: string;
  href?: string;
}) {
  const content = (
    <div className="h-full rounded-lg border border-border bg-background p-4 transition-shadow hover:shadow-md">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
  return href ? <Link href={href}>{content}</Link> : content;
}

export default async function DashboardPage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  // Trois requêtes indépendantes (aucune ne dépend du résultat d'une autre) —
  // parties en parallèle plutôt qu'enchaînées, cf. diagnostic chargement.
  const [pipeline, deals, objective] = await Promise.all([
    getSalesPipeline(supabase, workspace.id),
    getAllDeals(supabase, workspace.id),
    getActiveObjective(supabase, workspace.id),
  ]);
  const progress = objective ? computeObjectiveProgress(objective, deals) : null;

  const r1StageId = pipeline ? findStageId(pipeline.stages, "R1") : null;
  const r2StageId = pipeline ? findStageId(pipeline.stages, "R2") : null;
  const r3StageId = pipeline ? findStageId(pipeline.stages, "R3") : null;

  const r1Count = countOpenInStage(deals, r1StageId);
  const r2Count = countOpenInStage(deals, r2StageId);
  const r3Count = countOpenInStage(deals, r3StageId);

  const signedOneShot = signedOneShotRevenueForYear(deals, CURRENT_YEAR);
  const recurring = recurringTotals(deals);
  const recurringParts = [
    recurring.monthly > 0 ? `${formatAmount(recurring.monthly)} / mois` : null,
    recurring.annual > 0 ? `${formatAmount(recurring.annual)} / an` : null,
  ].filter((v): v is string => Boolean(v));

  const today = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  return (
    <div className="space-y-8 p-8">
      <div>
        <h1 className="font-heading text-2xl font-bold">
          Bonjour{user?.email ? `, ${user.email.split("@")[0]}` : ""}
        </h1>
        <p className="mt-1 text-muted-foreground capitalize">{today}</p>
      </div>

      <div className="rounded-xl border border-border bg-background p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="font-heading text-base font-semibold">Objectif de chiffre d&apos;affaires</p>
          <ObjectiveConfigDialog objective={objective} />
        </div>
        {!objective || !progress ? (
          <EmptyState
            icon={Target}
            title="Aucun objectif défini"
            description="Définis un objectif de chiffre d'affaires pour suivre ta progression."
          />
        ) : (
          <RevenueProgressBar
            label={objective.label}
            realized={progress.realized}
            target={objective.amount}
            forecast={progress.forecast}
          />
        )}
      </div>

      {!pipeline ? (
        <p className="text-sm text-muted-foreground">
          Le Pipeline Vente n&apos;est pas encore configuré : les indicateurs commerciaux
          s&apos;afficheront une fois la migration de base de données appliquée.
        </p>
      ) : (
        <div>
          <p className="mb-2 text-sm font-medium">Activité commerciale</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <IndicatorCard
              title="R1 Wenoble en cours"
              value={`${r1Count} affaire${r1Count > 1 ? "s" : ""}`}
              href="/ventes?stage=R1"
            />
            <IndicatorCard
              title="R2 en cours"
              value={`${r2Count} affaire${r2Count > 1 ? "s" : ""}`}
              href="/ventes?stage=R2"
            />
            <IndicatorCard
              title="R3 en cours"
              value={`${r3Count} affaire${r3Count > 1 ? "s" : ""}`}
              href="/ventes?stage=R3"
            />
            <IndicatorCard
              title={`CA signé ${CURRENT_YEAR} — Ponctuel`}
              value={formatAmount(signedOneShot)}
              href="/ventes/statistiques"
            />
            <IndicatorCard
              title="Revenus récurrents"
              value={recurringParts.length > 0 ? recurringParts.join(" · ") : "Non renseigné"}
              sub={recurringParts.length === 0 ? "Aucune affaire récurrente active" : undefined}
              href="/ventes/statistiques"
            />
          </div>
        </div>
      )}
    </div>
  );
}
