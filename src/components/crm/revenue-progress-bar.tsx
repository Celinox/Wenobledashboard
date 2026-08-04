function formatAmount(amount: number) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function RevenueProgressBar({
  label,
  realized,
  target,
  forecast,
}: {
  label: string;
  realized: number;
  target: number;
  forecast?: number | null;
}) {
  const percent = target > 0 ? (realized / target) * 100 : 0;
  const displayPercent = Math.round(percent * 10) / 10;
  const remaining = Math.max(0, target - realized);
  const fillWidth = Math.min(100, percent);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-sm font-semibold text-accent-orange">
          {displayPercent}% de l&apos;objectif atteint
        </p>
      </div>

      <div className="h-3 w-full overflow-hidden rounded-full bg-surface-subtle">
        <div
          className="h-full rounded-full bg-accent-orange transition-[width]"
          style={{ width: `${fillWidth}%` }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {formatAmount(realized)} réalisés sur {formatAmount(target)}
        </span>
        <span>{formatAmount(remaining)} restants</span>
      </div>

      {forecast != null && forecast > 0 && (
        <p className="text-xs text-accent-purple">
          Prévision avec les affaires en cours : {formatAmount(forecast)}
        </p>
      )}
    </div>
  );
}
