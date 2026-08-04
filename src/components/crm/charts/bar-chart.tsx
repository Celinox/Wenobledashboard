// Barres groupées simples en SVG — pour comparer plusieurs séries par période
// (ex. attendu / encaissé / retard) sans recourir à un camembert.
export type BarSeries = { label: string; color: string; values: number[] };

export function SimpleBarChart({
  labels,
  series,
  height = 180,
}: {
  labels: string[];
  series: BarSeries[];
  height?: number;
}) {
  const width = Math.max(320, labels.length * 90);
  const padding = 24;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const groupWidth = (width - padding * 2) / labels.length;
  const barWidth = Math.max(4, groupWidth / (series.length + 1) - 4);

  const barHeight = (v: number) => ((height - padding * 2) * v) / max;

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="min-w-full">
          <line
            x1={padding}
            y1={height - padding}
            x2={width - padding}
            y2={height - padding}
            stroke="var(--border)"
            strokeWidth={1}
          />
          {labels.map((label, i) => {
            const groupX = padding + i * groupWidth;
            return (
              <g key={label}>
                {series.map((s, si) => {
                  const bh = barHeight(s.values[i] ?? 0);
                  const bx = groupX + si * (barWidth + 4) + 4;
                  return (
                    <rect
                      key={s.label}
                      x={bx}
                      y={height - padding - bh}
                      width={barWidth}
                      height={bh}
                      fill={s.color}
                      rx={2}
                    />
                  );
                })}
                <text
                  x={groupX + groupWidth / 2}
                  y={height - 6}
                  fontSize={10}
                  textAnchor="middle"
                  fill="var(--muted-foreground)"
                >
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {series.map((s) => (
          <li key={s.label} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: s.color }} aria-hidden />
            {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
