import { NextResponse } from "next/server";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getMonthSummary, getCategoryBreakdown, getMonthlyComparison } from "@/lib/finance/monthly-analytics";
import { getOrCreatePeriod, derivePeriodDisplayStatus, getCacheStrategyForMonth } from "@/lib/finance/periods";

// Endpoint d'agrégation en un seul aller-retour — regroupe ce que les
// Server Components appellent déjà via Promise.all. Les pages elles-mêmes
// continuent d'appeler les fonctions serveur directement (jamais un fetch
// HTTP interne depuis un Server Component) ; cette route est un contrat
// d'API additionnel pour un usage futur (widgets, export, client léger).
export async function GET(_request: Request, context: { params: Promise<{ month: string }> }) {
  const { month } = await context.params;
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return NextResponse.json({ error: "Mois invalide (format attendu YYYY-MM)." }, { status: 400 });
  }
  const [y, m] = month.split("-").map(Number);
  const monthStart = new Date(y, m - 1, 1);
  const previousMonthStart = new Date(y, m - 2, 1);

  const { supabase, workspace } = await requireActiveWorkspace();

  const [current, previous, categoryBreakdown, period] = await Promise.all([
    getMonthSummary(supabase, workspace.id, monthStart),
    getMonthSummary(supabase, workspace.id, previousMonthStart),
    getCategoryBreakdown(supabase, workspace.id, monthStart),
    getOrCreatePeriod(supabase, workspace.id, monthStart),
  ]);
  const comparison = getMonthlyComparison(current, previous);
  const displayStatus = derivePeriodDisplayStatus(period, monthStart);

  return NextResponse.json(
    {
      month,
      status: period.status,
      displayStatus,
      syncStatus: period.sync_status,
      dataQualityScore: period.data_quality_score,
      summary: current,
      comparison,
      categoryBreakdown,
    },
    { headers: { "Cache-Control": getCacheStrategyForMonth(period.status) } }
  );
}
