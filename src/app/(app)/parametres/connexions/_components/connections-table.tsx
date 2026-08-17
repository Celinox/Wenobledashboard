"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MoreHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  AUTH_TYPE_LABELS,
  STATUS_LABELS,
  type WorkspaceIntegrationStatus,
  type WorkspaceIntegration,
} from "@/lib/integrations/types";
import {
  testExistingConnection,
  disableIntegration,
  reactivateIntegration,
  disconnectIntegration,
  deleteIntegration,
} from "@/lib/integrations/actions";
import { ConnectionDetailSheet } from "./connection-detail-sheet";

const STATUS_BADGE: Record<WorkspaceIntegrationStatus, string> = {
  not_configured: "bg-surface-subtle text-foreground",
  configuring: "bg-surface-subtle text-foreground",
  connected: "bg-emerald-100 text-emerald-800",
  syncing: "bg-accent-purple/10 text-accent-purple",
  connected_warning: "bg-amber-100 text-amber-800",
  error: "bg-red-100 text-red-800",
  auth_expired: "bg-red-100 text-red-800",
  insufficient_permissions: "bg-amber-100 text-amber-800",
  disabled: "bg-surface-subtle text-muted-foreground",
  disconnected: "bg-surface-subtle text-muted-foreground",
  deleting: "bg-surface-subtle text-muted-foreground",
};

function timeAgo(iso: string | null) {
  if (!iso) return "—";
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diffMs / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

export function ConnectionsTable({ integrations }: { integrations: WorkspaceIntegration[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selected, setSelected] = useState<WorkspaceIntegration | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    action: "disconnect" | "delete";
    integration: WorkspaceIntegration;
  } | null>(null);

  function run(promise: Promise<{ error?: string }>, message?: string) {
    startTransition(async () => {
      const result = await promise;
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      if (message) toast.success(message);
      router.refresh();
    });
  }

  function handleConfirm() {
    if (!confirmTarget) return;
    const fd = new FormData();
    fd.set("id", confirmTarget.integration.id);
    if (confirmTarget.action === "disconnect") {
      run(disconnectIntegration(fd), "Connexion déconnectée");
    } else {
      run(deleteIntegration(fd), "Connexion supprimée");
    }
    setConfirmTarget(null);
  }

  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[1100px] text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-subtle text-xs text-muted-foreground">
              <th className="px-3 py-2 text-left font-medium">Logiciel</th>
              <th className="px-3 py-2 text-left font-medium">Type</th>
              <th className="px-3 py-2 text-left font-medium">État</th>
              <th className="px-3 py-2 text-left font-medium">Compte</th>
              <th className="px-3 py-2 text-left font-medium">Dernière synchronisation</th>
              <th className="px-3 py-2 text-left font-medium">Dernière vérification</th>
              <th className="px-3 py-2 text-left font-medium">Créée par</th>
              <th className="w-10 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {integrations.map((i) => (
              <tr
                key={i.id}
                className="cursor-pointer border-b border-border last:border-0 hover:bg-surface-subtle"
                onClick={() => setSelected(i)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelected(i);
                  }
                }}
              >
                <td className="px-3 py-2 font-medium">
                  {i.provider?.name ?? i.name}
                  <p className="text-xs font-normal text-muted-foreground">
                    {i.name} {i.is_personal ? "· Personnelle" : "· Workspace"}
                  </p>
                </td>
                <td className="px-3 py-2 text-muted-foreground">{AUTH_TYPE_LABELS[i.auth_type]}</td>
                <td className="px-3 py-2">
                  <Badge className={STATUS_BADGE[i.status]}>{STATUS_LABELS[i.status]}</Badge>
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                  {i.external_account_name ?? (i.is_personal ? i.owner?.full_name || i.owner?.email : "—") ?? "—"}
                </td>
                <td className="px-3 py-2 text-muted-foreground">{timeAgo(i.last_sync_at)}</td>
                <td className="px-3 py-2 text-muted-foreground">{timeAgo(i.last_checked_at)}</td>
                <td className="px-3 py-2 text-muted-foreground">
                  {i.created_by?.full_name || i.created_by?.email || "—"}
                </td>
                <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button variant="ghost" size="icon" disabled={isPending}>
                          <MoreHorizontal className="size-4" />
                        </Button>
                      }
                    />
                    <DropdownMenuContent align="end" className="w-56">
                      <DropdownMenuItem onClick={() => setSelected(i)}>Ouvrir</DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() =>
                          run(testExistingConnection(i.id), "Test lancé — résultat mis à jour")
                        }
                      >
                        Tester la connexion
                      </DropdownMenuItem>
                      {(i.status === "error" || i.status === "auth_expired") && (
                        <DropdownMenuItem
                          onClick={() => run(testExistingConnection(i.id), "Reconnexion tentée")}
                        >
                          Reconnecter
                        </DropdownMenuItem>
                      )}
                      {i.status === "disabled" ? (
                        <DropdownMenuItem
                          onClick={() => {
                            const fd = new FormData();
                            fd.set("id", i.id);
                            run(reactivateIntegration(fd), "Connexion réactivée");
                          }}
                        >
                          Réactiver
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem
                          onClick={() => {
                            const fd = new FormData();
                            fd.set("id", i.id);
                            run(disableIntegration(fd), "Connexion désactivée");
                          }}
                        >
                          Désactiver
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => setConfirmTarget({ action: "disconnect", integration: i })}
                      >
                        Déconnecter
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => setConfirmTarget({ action: "delete", integration: i })}
                      >
                        Supprimer
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConnectionDetailSheet
        integration={selected}
        open={selected !== null}
        onOpenChange={(open) => !open && setSelected(null)}
      />

      <AlertDialog open={confirmTarget !== null} onOpenChange={(open) => !open && setConfirmTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmTarget?.action === "disconnect"
                ? `Déconnecter ${confirmTarget.integration.name} ?`
                : `Supprimer la configuration de ${confirmTarget?.integration.name} ?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmTarget?.action === "disconnect"
                ? "Les identifiants seront révoqués et plus rien ne sera synchronisé. Les données déjà importées dans Wenoble sont conservées."
                : "La configuration locale est supprimée. Les données déjà importées ne sont pas effacées automatiquement."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction disabled={isPending} onClick={handleConfirm}>
              Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
