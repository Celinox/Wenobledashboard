"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ProfileRow } from "@/lib/crm/queries";

// Filtre "Responsable" partagé entre Pipeline Vente, Statistiques et
// Historique (§14 du prompt Vente) : même clé de query string `owner` sur
// les trois vues, ce qui permet à `TertiaryNavBar` de la conserver
// automatiquement en changeant d'onglet.
export function SalesOwnerFilter({ profiles }: { profiles: ProfileRow[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const owner = searchParams.get("owner") ?? "all";

  function setOwner(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "all") params.delete("owner");
    else params.set("owner", value);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <Select value={owner} onValueChange={(v) => setOwner(v ?? "all")}>
      <SelectTrigger className="w-52">
        <SelectValue placeholder="Tous les responsables">
          {(value: string | null) =>
            !value || value === "all"
              ? "Tous les responsables"
              : profiles.find((p) => p.id === value)?.full_name || "Responsable"
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Tous les responsables</SelectItem>
        {profiles.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.full_name || p.email}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
