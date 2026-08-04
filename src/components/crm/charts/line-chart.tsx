// Courbe simple en SVG, sans librairie externe — pour les évolutions dans le
// temps (jamais un camembert pour une évolution). Fond blanc, palette limitée,
// valeurs lisibles en légende plutôt que seulement au survol.
export type LineSeries = { label: string; color: string; values: number[] };

export function SimpleLineChart({
  labels,
  series,
  height = 180,
}: {
  labels: string[];
  series: LineSeries[];
  height?: number;
}) {
  const width = Math.max(320, labels.length * 60);
  const padding = 24;
  const allValues = series.flatMap((s) => s.values);
  const max = Math.max(1, ...allValues);
  const min = Math.min(0, ...allValues);
  const range = max - min || 1;

  const x = (i: number) =>
    labels.length > 1 ? padding + (i / (labels.length - 1)) * (width - padding * 2) : width / 2;
  const y = (v: number) => height - padding - ((v - min) / range) * (height - padding * 2);

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="min-w-full">
          <line x1={padding} y1={y(0)} x2={width - padding} y2={y(0)} stroke="var(--border)" strokeWidth={1} />
          {series.map((s) => (
            <polyline
              key={s.label}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
            />
          ))}
          {series.map((s) =>
            s.values.map((v, i) => (
              <circle key={`${s.label}-${i}`} cx={x(i)} cy={y(v)} r={2.5} fill={s.color} />
            ))
          )}
          {labels.map((label, i) => (
            <text key={label} x={x(i)} y={height - 6} fontSize={10} textAnchor="middle" fill="var(--muted-foreground)">
              {label}
            </text>
          ))}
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
