import { requireActiveWorkspace } from "@/lib/workspace/session";
import { detectRecurringCharges } from "@/lib/finance/recurring";
import { getFinanceExpenses } from "@/lib/finance/queries";

function formatAmount(amount: number) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(amount);
}

// Grille mensuelle simple (CSS, pas de lib de calendrier externe) — un jour
// par cellule, échéances de finance_expenses.due_date positionnées dessus.
function ChargesCalendar({ monthStart, dueByDay }: { monthStart: Date; dueByDay: Map<number, { name: string; amount: number }[]> }) {
  const daysInMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const firstWeekday = (monthStart.getDay() + 6) % 7; // lundi = 0
  const cells = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];

  return (
    <div className="grid grid-cols-7 gap-1 text-xs">
      {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => (
        <div key={d} className="pb-1 text-center font-medium text-muted-foreground">
          {d}
        </div>
      ))}
      {cells.map((day, i) => (
        <div key={i} className={`min-h-16 rounded-md border p-1 ${day ? "border-border" : "border-transparent"}`}>
          {day && (
            <>
              <p className="text-muted-foreground">{day}</p>
              {(dueByDay.get(day) ?? []).map((item, j) => (
                <p key={j} className="truncate rounded bg-accent-orange/10 px-1 text-accent-orange" title={`${item.name} · ${formatAmount(item.amount)}`}>
                  {item.name}
                </p>
              ))}
            </>
          )}
        </div>
      ))}
    </div>
  );
}

export default async function RecurringChargesPage() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [recurring, expenses] = await Promise.all([detectRecurringCharges(supabase, workspace.id), getFinanceExpenses(supabase, workspace.id, 200)]);

  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const dueByDay = new Map<number, { name: string; amount: number }[]>();
  for (const e of expenses) {
    if (!e.due_date) continue;
    const d = new Date(e.due_date);
    if (d < monthStart || d >= monthEnd) continue;
    const day = d.getDate();
    if (!dueByDay.has(day)) dueByDay.set(day, []);
    dueByDay.get(day)!.push({ name: e.supplier_name ?? "Fournisseur inconnu", amount: e.amount_including_tax });
  }
  const totalMonthlyRunRate = recurring.reduce((s, c) => s + c.monthlyRunRate, 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold text-foreground">Charges récurrentes</h1>
        <p className="text-sm text-muted-foreground">
          Détection automatique — une contrepartie n&apos;est retenue que si elle apparaît sur au moins 3 des 6 derniers mois à montant stable (±15 %). Jamais une
          seule transaction.
        </p>
      </div>

      <div className="rounded-lg border border-border p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Run-rate mensuel des charges récurrentes détectées</p>
        <p className="mt-1 text-2xl font-semibold text-foreground">{formatAmount(totalMonthlyRunRate)}</p>
      </div>

      <div className="rounded-lg border border-border p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Charges détectées ({recurring.length})</h2>
        {recurring.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune charge récurrente détectée pour l&apos;instant — il faut au moins 3 mois d&apos;historique cohérent par fournisseur.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Fournisseur</th>
                  <th className="px-3 py-2 font-medium text-right">Montant moyen / mois</th>
                  <th className="px-3 py-2 font-medium">Mois observés</th>
                  <th className="px-3 py-2 font-medium">Confiance</th>
                </tr>
              </thead>
              <tbody>
                {recurring.map((c) => (
                  <tr key={c.counterpartyName} className="border-b border-border last:border-0">
                    <td className="px-3 py-2 text-foreground">{c.counterpartyName}</td>
                    <td className="px-3 py-2 text-right text-foreground">{formatAmount(c.monthlyRunRate)}</td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {c.monthsPresent} / {c.monthsObserved}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full border px-2 py-0.5 text-xs ${c.confidence === "high" ? "border-success/40 bg-success/10 text-success" : "border-accent-orange/40 bg-accent-orange/10 text-accent-orange"}`}>
                        {c.confidence === "high" ? "Élevée" : "Moyenne"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-lg border border-border p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Calendrier des échéances — {monthStart.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}
        </h2>
        <ChargesCalendar monthStart={monthStart} dueByDay={dueByDay} />
      </div>
    </div>
  );
}
