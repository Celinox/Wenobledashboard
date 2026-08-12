// Détection de charges récurrentes (Phase B4) — statistiquement robuste :
// une seule transaction ne qualifie jamais une charge de récurrente.
// Regroupe par contrepartie normalisée sur les 6 derniers mois, ne retient
// que celles présentes sur au moins 3 mois distincts à montant stable
// (tolérance ±15% autour de la médiane).
import type { SupabaseClient } from "@supabase/supabase-js";
import { toLocalIsoDate } from "./monthly-analytics";

export type RecurringCharge = {
  counterpartyName: string;
  monthsPresent: number;
  monthsObserved: number;
  averageAmount: number;
  monthlyRunRate: number;
  confidence: "high" | "medium";
};

const LOOKBACK_MONTHS = 6;
const MIN_MONTHS_PRESENT = 3;
const AMOUNT_TOLERANCE = 0.15;

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export async function detectRecurringCharges(supabase: SupabaseClient, workspaceId: string): Promise<RecurringCharge[]> {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - (LOOKBACK_MONTHS - 1), 1);

  const { data } = await supabase
    .from("finance_transactions")
    .select("counterparty_name, amount, occurred_at")
    .eq("workspace_id", workspaceId)
    .eq("direction", "debit")
    .gte("occurred_at", toLocalIsoDate(from));

  // counterparty -> monthKey -> montants du mois (peut y avoir plusieurs transactions)
  const byCounterparty = new Map<string, Map<string, number[]>>();
  for (const row of data ?? []) {
    const rawName = (row.counterparty_name as string | null)?.trim();
    if (!rawName) continue;
    const key = normalizeName(rawName);
    const d = new Date(row.occurred_at as string);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (!byCounterparty.has(key)) byCounterparty.set(key, new Map());
    const byMonth = byCounterparty.get(key)!;
    if (!byMonth.has(monthKey)) byMonth.set(monthKey, []);
    byMonth.get(monthKey)!.push(Number(row.amount));
  }

  // Conserve le libellé d'affichage réel (première contrepartie observée pour cette clé normalisée).
  const displayNames = new Map<string, string>();
  for (const row of data ?? []) {
    const rawName = (row.counterparty_name as string | null)?.trim();
    if (!rawName) continue;
    const key = normalizeName(rawName);
    if (!displayNames.has(key)) displayNames.set(key, rawName);
  }

  const results: RecurringCharge[] = [];
  for (const [key, byMonth] of byCounterparty) {
    const monthlyTotals = Array.from(byMonth.values()).map((amounts) => amounts.reduce((s, a) => s + a, 0));
    const monthsObserved = byMonth.size;
    if (monthsObserved < MIN_MONTHS_PRESENT) continue;

    const med = median(monthlyTotals);
    if (med <= 0) continue;
    const consistentMonths = monthlyTotals.filter((amount) => Math.abs(amount - med) / med <= AMOUNT_TOLERANCE);
    if (consistentMonths.length < MIN_MONTHS_PRESENT) continue;

    const averageAmount = consistentMonths.reduce((s, a) => s + a, 0) / consistentMonths.length;
    results.push({
      counterpartyName: displayNames.get(key) ?? key,
      monthsPresent: consistentMonths.length,
      monthsObserved,
      averageAmount,
      monthlyRunRate: averageAmount,
      confidence: consistentMonths.length >= LOOKBACK_MONTHS - 2 ? "high" : "medium",
    });
  }

  return results.sort((a, b) => b.monthlyRunRate - a.monthlyRunRate);
}

export async function getRecurringRunRate(supabase: SupabaseClient, workspaceId: string): Promise<number> {
  const charges = await detectRecurringCharges(supabase, workspaceId);
  return charges.reduce((s, c) => s + c.monthlyRunRate, 0);
}
