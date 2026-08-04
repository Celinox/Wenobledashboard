"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Link2 } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import type { DealAssociationStatus } from "@/lib/crm/types";
import {
  associateEmailWithDeal,
  associateMeetingWithDeal,
} from "@/lib/crm/server-actions/communications";

export function AssociateDealControl({
  kind,
  id,
  deals,
  currentDealId,
  associationStatus,
  onAssociated,
}: {
  kind: "email" | "meeting";
  id: string;
  deals: { id: string; name: string }[];
  currentDealId: string | null;
  associationStatus: DealAssociationStatus;
  onAssociated?: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const action = kind === "email" ? associateEmailWithDeal : associateMeetingWithDeal;

  function handleChange(dealId: string | null) {
    const fd = new FormData();
    fd.set("id", id);
    fd.set("dealId", dealId ?? "");
    startTransition(async () => {
      const result = await action(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(dealId ? "Affaire associée" : "Association retirée");
      router.refresh();
      onAssociated?.();
    });
  }

  return (
    <div className="flex items-center gap-2 rounded-md bg-surface-subtle px-2.5 py-2 text-sm">
      <Link2 className="size-3.5 shrink-0 text-muted-foreground" />
      <Select
        value={currentDealId ?? "none"}
        onValueChange={(v) => handleChange(v === "none" ? null : v)}
      >
        <SelectTrigger className="h-7 flex-1 border-none bg-transparent px-1 shadow-none">
          <SelectValue placeholder="Aucune affaire associée">
            {(value: string | null) => {
              if (!value || value === "none") return "Aucune affaire associée";
              return deals.find((d) => d.id === value)?.name ?? "Aucune affaire associée";
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">Aucune affaire associée</SelectItem>
          {deals.map((d) => (
            <SelectItem key={d.id} value={d.id}>
              {d.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {associationStatus === "unconfirmed" && (
        <Badge variant="secondary" className="shrink-0 text-[10px]">
          À confirmer
        </Badge>
      )}
      {isPending && <span className="text-xs text-muted-foreground">...</span>}
    </div>
  );
}
