import Link from "next/link";
import { BarChart3, X, Settings2 } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getProfiles } from "@/lib/crm/queries";
import {
  getSalesPipeline,
  getSalesDealsByStageIds,
  getTransitionsForPipeline,
} from "@/lib/sales/queries";
import { applySalesFilters, computeSalesStats, periodToRange, type SourceStat } from "@/lib/sales/stats";
import { EmptyState } from "@/components/crm/empty-state";
import { DonutChart } from "@/components/crm/charts/donut-chart";
import { Button } from "@/components/ui/button";
import { StatsFilterBar } from "./_components/stats-filter-bar";

const STAGE_ORDER = ["R1", "R2", "R3", "En attente de réponse", "Gagné", "Perdu"];

// Palette volontairement limitée et sobre (charte Wenoble), réutilisée pour tous
// les graphiques de cette page plutôt qu'une couleur par donnée.
const SOURCE_PALETTE = ["#FF8800", "#5100FF", "#050019", "#94a3b8", "#c4b5fd", "#fdba74"];

function formatAmount(amount: number) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatPercent(value: number | null) {
  return value == null ? "—" : `${Math.round(value * 100)}%`;
}

// Un taux de closing à null signifie "aucune affaire clôturée", jamais "0 %" —
// afficher un libellé explicite plutôt qu'un pourcentage trompeur.
function formatClosingRate(value: number | null) {
  return value == null ? "Non calculable" : `${Math.round(value * 100)}%`;
}

function formatDays(value: number | null) {
  return value == null ? "—" : `${Math.round(value)} j`;
}

function Indicator({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function ConversionCard({
  label,
  fromCount,
  toCount,
  rate,
}: {
  label: string;
  fromCount: number;
  toCount: number;
  rate: number | null;
}) {
  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{formatPercent(rate)}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {toCount} affaire{toCount > 1 ? "s" : ""} sur {fromCount} entrée{fromCount > 1 ? "s" : ""}
      </p>
    </div>
  );
}

export default async function VentesStatistiquesPage({
  searchParams,
}: {
  searchParams: Promise<{
    owner?: string;
    source?: string;
    period?: string;
    from?: string;
    to?: string;
    status?: string;
    revenue?: string;
    sourceSort?: string;
    sourceDir?: string;
  }>;
}) {
  const { owner, source, period, from, to, status, revenue, sourceSort, sourceDir } =
    await searchParams;
  const { supabase, workspace } = await requireActiveWorkspace();
  const pipeline = await getSalesPipeline(supabase, workspace.id);

  if (!pipeline) {
    return (
      <div className="p-8">
        <EmptyState
          icon={BarChart3}
          title="Aucune statistique disponible"
          description="Le Pipeline Vente n'est pas encore configuré (migration de base de données requise)."
        />
      </div>
    );
  }

  const stageIds = pipeline.stages.map((s) => s.id);
  const [allDeals, transitions, profiles] = await Promise.all([
    getSalesDealsByStageIds(supabase, stageIds),
    getTransitionsForPipeline(supabase, pipeline.id),
    getProfiles(supabase, workspace.id),
  ]);

  const { sinceDate, untilDate } = periodToRange(period ?? "all", new Date(), { from, to });

  const deals = applySalesFilters(allDeals, {
    ownerId: owner,
    source,
    sinceDate,
    untilDate,
    status: status === "open" || status === "won" || status === "lost" ? status : undefined,
    revenueType: revenue === "one_shot" || revenue === "recurring" ? revenue : undefined,
  });

  const stats = computeSalesStats(deals, transitions, pipeline.stages);
  const sources = Array.from(
    new Set(allDeals.map((d) => d.source).filter((s): s is string => !!s))
  ).sort();

  function buildHref(overrides: Record<string, string | undefined>) {
    const params = new URLSearchParams();
    const current: Record<string, string | undefined> = {
      owner,
      source,
      period,
      from,
      to,
      status,
      revenue,
      sourceSort,
      sourceDir,
    };
    for (const [key, value] of Object.entries({ ...current, ...overrides })) {
      if (value) params.set(key, value);
    }
    const qs = params.toString();
    return qs ? `/ventes/statistiques?${qs}` : "/ventes/statistiques";
  }

  const SOURCE_SORT_FIELDS: Record<string, keyof SourceStat> = {
    r1: "r1",
    won: "won",
    closing: "closingRate",
    ca: "montantSigne",
    panier: "panierMoyen",
  };
  const activeSortField = SOURCE_SORT_FIELDS[sourceSort ?? "r1"] ?? "r1";
  const sortDir = sourceDir === "asc" ? 1 : -1;
  const sortedSourceBreakdown = [...stats.sourceBreakdown].sort((a, b) => {
    const av = a[activeSortField] ?? -1;
    const bv = b[activeSortField] ?? -1;
    return av === bv ? 0 : (av < bv ? -1 : 1) * sortDir;
  });

  const closingSegments = [
    { label: "Gagnées", value: stats.wonCount, color: "#10b981" },
    { label: "Perdues", value: stats.lostCount, color: "#FF8800" },
    { label: "En cours", value: stats.totalOpen, color: "#e2e2e2" },
  ];

  const sourceSegments = stats.sourceBreakdown.map((s, i) => ({
    label: s.source,
    value: s.r1,
    color: SOURCE_PALETTE[i % SOURCE_PALETTE.length],
    href: buildHref({ source: s.source }),
  }));

  function sortHeader(field: string, label: string) {
    const isActive = (sourceSort ?? "r1") === field;
    const nextDir = isActive && sourceDir !== "asc" ? "asc" : "desc";
    return (
      <Link
        href={buildHref({ sourceSort: field, sourceDir: nextDir })}
        className={`inline-flex items-center gap-0.5 hover:text-foreground ${isActive ? "text-foreground" : ""}`}
      >
        {label}
        {isActive && <span className="text-[10px]">{sourceDir === "asc" ? "▲" : "▼"}</span>}
      </Link>
    );
  }

  return (
    <div className="space-y-6 p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-lg font-semibold">Statistiques — Pipeline Vente</h1>
          <p className="text-sm text-muted-foreground">
            Basées uniquement sur les déplacements confirmés comme statistiquement significatifs.
          </p>
        </div>
        <Link href="/ventes/sources">
          <Button variant="outline" size="sm">
            <Settings2 className="size-4" />
            Gérer les sources
          </Button>
        </Link>
      </div>
      <StatsFilterBar profiles={profiles} sources={sources} />

      {source && (
        <div className="flex items-center justify-between rounded-md bg-accent-purple/10 px-3 py-2 text-sm">
          <span>
            Filtré sur la source <strong>{source}</strong>
          </span>
          <Link
            href={buildHref({ source: undefined })}
            className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" />
            Réinitialiser
          </Link>
        </div>
      )}

      {source && deals.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="Aucune affaire ne correspond à cette source sur la période sélectionnée."
          description="Réinitialise le filtre ou choisis une autre source pour continuer à explorer les statistiques."
        />
      ) : null}

      <div>
        <p className="mb-2 text-sm font-medium">Répartition par étape</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {STAGE_ORDER.map((name) => (
            <Indicator key={name} label={name} value={String(stats.stageCounts[name] ?? 0)} />
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-border bg-background p-4">
          <p className="mb-3 text-sm font-medium">Taux de closing</p>
          <DonutChart
            segments={closingSegments}
            centerValue={formatClosingRate(stats.tauxClosingGlobal)}
            centerLabel="closing"
          />
          <p className="mt-3 text-xs text-muted-foreground">
            Taux de closing = gagnées ÷ (gagnées + perdues) × 100. Les affaires encore en cours ne
            sont pas comptées dans ce taux.
          </p>
        </div>

        <div className="rounded-lg border border-border bg-background p-4">
          <p className="mb-3 text-sm font-medium">Répartition des R1 par source</p>
          {sourceSegments.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune affaire n&apos;a encore atteint R1.</p>
          ) : (
            <DonutChart
              segments={sourceSegments}
              centerValue={String(stats.sourceBreakdown.reduce((s, x) => s + x.r1, 0))}
              centerLabel="R1"
            />
          )}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-medium">Performance par source</p>
          <p className="text-xs text-muted-foreground">Clique sur une source pour filtrer la page</p>
        </div>
        {stats.sourceBreakdown.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune donnée disponible sur cette période.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-subtle text-xs text-muted-foreground">
                  <th className="px-3 py-2 text-left font-medium">Source</th>
                  <th className="px-3 py-2 text-right font-medium">{sortHeader("r1", "R1")}</th>
                  <th className="px-3 py-2 text-right font-medium">R2</th>
                  <th className="px-3 py-2 text-right font-medium">R3</th>
                  <th className="px-3 py-2 text-right font-medium">{sortHeader("won", "Gagnées")}</th>
                  <th className="px-3 py-2 text-right font-medium">Perdues</th>
                  <th className="px-3 py-2 text-right font-medium">En cours</th>
                  <th className="px-3 py-2 text-right font-medium">{sortHeader("closing", "Closing")}</th>
                  <th className="px-3 py-2 text-right font-medium">{sortHeader("ca", "CA signé")}</th>
                  <th className="px-3 py-2 text-right font-medium">{sortHeader("panier", "Panier moyen")}</th>
                </tr>
              </thead>
              <tbody>
                {sortedSourceBreakdown.map((s) => (
                  <tr key={s.source} className="border-b border-border last:border-0 hover:bg-surface-subtle">
                    <td className="px-3 py-2">
                      <Link
                        href={buildHref({ source: s.source })}
                        className="font-medium hover:text-accent-purple"
                      >
                        {s.source}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-right">{s.r1}</td>
                    <td className="px-3 py-2 text-right">{s.r2}</td>
                    <td className="px-3 py-2 text-right">{s.r3}</td>
                    <td className="px-3 py-2 text-right">{s.won}</td>
                    <td className="px-3 py-2 text-right">{s.lost}</td>
                    <td className="px-3 py-2 text-right">{s.open}</td>
                    <td className="px-3 py-2 text-right">
                      {s.closingRate == null ? (
                        <span className="text-muted-foreground">Non calculable</span>
                      ) : (
                        `${Math.round(s.closingRate * 100)}%`
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">{formatAmount(s.montantSigne)}</td>
                    <td className="px-3 py-2 text-right">{formatAmount(s.panierMoyen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Signature</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Indicator label="Montant signé" value={formatAmount(stats.montantSigne)} />
          <Indicator label="Panier moyen" value={formatAmount(stats.panierMoyen)} />
          <Indicator
            label="Taux de closing global"
            value={formatClosingRate(stats.tauxClosingGlobal)}
            sub={`${stats.wonCount} gagnées / ${stats.lostCount} perdues`}
          />
          <Indicator label="Durée moyenne du cycle" value={formatDays(stats.dureeMoyenneCycleJours)} />
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Conversion entre les rendez-vous</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <ConversionCard label="R1 → R2" {...stats.passage.r1ToR2} />
          <ConversionCard label="R2 → R3" {...stats.passage.r2ToR3} />
          <ConversionCard label="R2 → Gagné" {...stats.passage.r2ToGagne} />
          <ConversionCard label="R3 → Gagné" {...stats.passage.r3ToGagne} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-medium">Motifs de perte</p>
          {stats.pertes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune affaire perdue sur la période.</p>
          ) : (
            <ul className="space-y-1.5">
              {stats.pertes.map((p) => (
                <li
                  key={p.reason}
                  className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
                >
                  <span>{p.label}</span>
                  <span className="text-muted-foreground">
                    {p.count} ({Math.round(p.percent)}%)
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <p className="mb-2 text-sm font-medium">Parcours de vente (affaires gagnées)</p>
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
              <span>Avec R3</span>
              <span className="text-muted-foreground">
                {stats.parcours.avecR3.count} · cycle moyen{" "}
                {formatDays(stats.parcours.avecR3.dureeMoyenneJours)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
              <span>Sans R3</span>
              <span className="text-muted-foreground">
                {stats.parcours.sansR3.count} · cycle moyen{" "}
                {formatDays(stats.parcours.sansR3.dureeMoyenneJours)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
