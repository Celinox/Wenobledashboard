"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { getSources, type Source } from "@/lib/crm/sources-queries";
import { getActiveWorkspaceId } from "@/lib/workspace/actions";

export type PendingSourceMove = { dealId: string; dealName: string; toStageId: string };

// Bloque temporairement le passage en R1 tant qu'aucune source n'est renseignée
// sur l'affaire — nécessaire pour analyser l'origine des rendez-vous commerciaux.
// Ne propose que les sources actives, configurées via « Gérer les sources ».
export function SourceRequiredDialog({
  pendingMove,
  onCancel,
  onConfirm,
}: {
  pendingMove: PendingSourceMove | null;
  onCancel: () => void;
  onConfirm: (source: string, sourceId: string) => void;
}) {
  const [sources, setSources] = useState<Source[] | null>(null);
  const [selectedId, setSelectedId] = useState("");

  useEffect(() => {
    if (!pendingMove) return;
    const supabase = createClient();
    getActiveWorkspaceId().then((workspaceId) =>
      getSources(supabase, workspaceId, { includeArchived: false }).then(setSources)
    );
  }, [pendingMove]);

  if (!pendingMove) return null;

  const selectedSource = sources?.find((s) => s.id === selectedId);
  const canConfirm = Boolean(selectedSource);

  function reset() {
    setSelectedId("");
    setSources(null);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          reset();
          onCancel();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Quelle est la source de ce R1 ?</DialogTitle>
          <DialogDescription>
            « {pendingMove.dealName} » n&apos;a pas encore de source renseignée. Elle est
            nécessaire pour analyser précisément l&apos;origine des rendez-vous commerciaux.
          </DialogDescription>
        </DialogHeader>

        {sources && sources.length === 0 ? (
          <div className="space-y-3 text-sm">
            <p className="text-destructive">
              Aucune source active n&apos;est configurée. Ajoute une source avant de continuer.
            </p>
            <Link href="/ventes/sources" className="text-accent-purple underline">
              Gérer les sources
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Source</Label>
              <Select value={selectedId || undefined} onValueChange={(v) => setSelectedId(v ?? "")}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choisir une source">
                    {(v: string | null) => sources?.find((s) => s.id === v)?.name ?? "Choisir une source"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(sources ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => {
              reset();
              onCancel();
            }}
          >
            Annuler
          </Button>
          {!(sources && sources.length === 0) && (
            <Button
              disabled={!canConfirm}
              onClick={() => {
                if (!selectedSource) return;
                onConfirm(selectedSource.name, selectedSource.id);
                reset();
              }}
            >
              Valider et déplacer
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
