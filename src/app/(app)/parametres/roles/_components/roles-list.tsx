"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Plus, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import type { Permission, WorkspaceRole } from "@/lib/permissions/types";
import { archiveRole, duplicateRole } from "@/lib/permissions/actions";
import { RoleEditorDialog } from "./role-editor-dialog";

export function RolesList({
  roles,
  allPermissions,
  grantedByRole,
}: {
  roles: WorkspaceRole[];
  allPermissions: Permission[];
  grantedByRole: Record<string, string[]>;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<WorkspaceRole | "new" | null>(null);
  const [confirmArchive, setConfirmArchive] = useState<WorkspaceRole | null>(null);

  function handleDuplicate(role: WorkspaceRole) {
    const name = window.prompt(`Nom du nouveau rôle (copie de « ${role.name} »)`, `${role.name} (copie)`);
    if (!name) return;
    const fd = new FormData();
    fd.set("roleId", role.id);
    fd.set("name", name);
    startTransition(async () => {
      const result = await duplicateRole(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Rôle dupliqué.");
        router.refresh();
      }
    });
  }

  function handleArchive() {
    if (!confirmArchive) return;
    const fd = new FormData();
    fd.set("roleId", confirmArchive.id);
    startTransition(async () => {
      const result = await archiveRole(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Rôle archivé.");
        router.refresh();
      }
      setConfirmArchive(null);
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button onClick={() => setEditing("new")}>
          <Plus className="size-4" />
          Créer un rôle
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {roles.map((role) => {
          const granted = grantedByRole[role.id] ?? [];
          const sensitiveCount = allPermissions.filter((p) => granted.includes(p.id) && p.is_sensitive).length;
          return (
            <div key={role.id} className="flex flex-col gap-2 rounded-lg border border-border p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-medium text-foreground">{role.name}</h3>
                {role.is_system && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">Système</span>}
              </div>
              {role.description && <p className="text-xs text-muted-foreground">{role.description}</p>}
              <p className="text-xs text-muted-foreground">
                {granted.length} permission{granted.length > 1 ? "s" : ""} · {role.member_count ?? 0} membre{(role.member_count ?? 0) > 1 ? "s" : ""}
              </p>
              {sensitiveCount > 0 && (
                <p className="flex items-center gap-1 text-xs text-warning">
                  <ShieldAlert className="size-3.5" />
                  {sensitiveCount} permission{sensitiveCount > 1 ? "s" : ""} sensible{sensitiveCount > 1 ? "s" : ""}
                </p>
              )}
              <div className="mt-2 flex gap-1.5">
                <Button variant="outline" size="sm" onClick={() => setEditing(role)} disabled={role.role_key === "owner"}>
                  {role.role_key === "owner" ? "Non modifiable" : "Modifier"}
                </Button>
                <Button variant="ghost" size="icon-sm" onClick={() => handleDuplicate(role)} disabled={isPending} aria-label="Dupliquer">
                  <Copy className="size-4" />
                </Button>
                {!role.is_system && (
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmArchive(role)}>
                    Archiver
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {editing && (
        <RoleEditorDialog
          role={editing === "new" ? null : editing}
          allPermissions={allPermissions}
          initialPermissionIds={editing === "new" ? [] : grantedByRole[editing.id] ?? []}
          onClose={() => setEditing(null)}
        />
      )}

      <AlertDialog open={Boolean(confirmArchive)} onOpenChange={(open) => !open && setConfirmArchive(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archiver « {confirmArchive?.name} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le rôle ne sera plus proposé pour de nouvelles attributions. Il doit être libre de tout membre.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleArchive} disabled={isPending}>
              Archiver
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
