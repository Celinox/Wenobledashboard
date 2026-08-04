import Link from "next/link";

// Anneau simple en CSS (conic-gradient), sans librairie externe. La légende
// affiche systématiquement valeurs et pourcentages en texte — la lecture ne
// dépend jamais du survol de la souris.
export type DonutSegment = { label: string; value: number; color: string; href?: string };

export function DonutChart({
  segments,
  centerLabel,
  centerValue,
}: {
  segments: DonutSegment[];
  centerLabel?: string;
  centerValue?: string;
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  let cumulative = 0;
  const stops = segments
    .filter((s) => s.value > 0)
    .map((s) => {
      const start = total > 0 ? (cumulative / total) * 100 : 0;
      cumulative += s.value;
      const end = total > 0 ? (cumulative / total) * 100 : 0;
      return `${s.color} ${start}% ${end}%`;
    })
    .join(", ");

  return (
    <div className="flex flex-wrap items-center gap-5">
      <div
        className="relative size-32 shrink-0 rounded-full"
        style={{
          background:
            total > 0 ? `conic-gradient(${stops})` : "var(--color-surface-subtle, #f2f2f2)",
        }}
      >
        <div className="absolute inset-3 flex flex-col items-center justify-center rounded-full bg-background text-center">
          {centerValue && <span className="text-lg leading-tight font-semibold">{centerValue}</span>}
          {centerLabel && (
            <span className="text-[10px] leading-tight text-muted-foreground">{centerLabel}</span>
          )}
        </div>
      </div>
      <ul className="min-w-40 flex-1 space-y-1.5 text-sm">
        {segments.map((s) => {
          const content = (
            <>
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: s.color }}
                aria-hidden
              />
              <span className="flex-1 truncate">{s.label}</span>
              <span className="font-medium">{s.value}</span>
              <span className="w-10 text-right text-xs text-muted-foreground">
                {total > 0 ? Math.round((s.value / total) * 100) : 0}%
              </span>
            </>
          );
          return (
            <li key={s.label}>
              {s.href ? (
                <Link href={s.href} className="flex items-center gap-2 hover:text-accent-purple">
                  {content}
                </Link>
              ) : (
                <div className="flex items-center gap-2">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
