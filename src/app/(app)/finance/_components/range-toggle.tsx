import Link from "next/link";
import type { RangePreset } from "@/lib/finance/analytics";

const RANGE_LABELS: Record<RangePreset, string> = { "3M": "3M", "6M": "6M", "12M": "12M", "24M": "24M", YTD: "YTD", ALL: "Tout" };
const RANGES: RangePreset[] = ["3M", "6M", "12M", "24M", "YTD", "ALL"];

// Toggle de plage — état dans l'URL (?range=), jamais en state client seul, pour rester partageable/rechargeable.
export function RangeToggle({ basePath, active, extraParams }: { basePath: string; active: RangePreset; extraParams?: Record<string, string> }) {
  return (
    <div className="flex items-center gap-1 rounded-lg border border-border p-0.5 text-xs">
      {RANGES.map((r) => {
        const params = new URLSearchParams({ ...extraParams, range: r });
        return (
          <Link
            key={r}
            href={`${basePath}?${params.toString()}`}
            className={`rounded-md px-2 py-1 font-medium ${r === active ? "bg-accent-orange/10 text-accent-orange" : "text-muted-foreground hover:bg-surface-subtle"}`}
          >
            {RANGE_LABELS[r]}
          </Link>
        );
      })}
    </div>
  );
}
