"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PERMISSION_MODULE_LABELS, type Permission, type WorkspaceRole } from "@/lib/permissions/types";
import { createCustomRole, updateRolePermissions } from "@/lib/permissions/actions";

function groupByModule(permissions: Permission[]) {
  const groups = new Map<string, Permission[]>();
  for (const p of permissions) {
    if (!groups.has(p.module)) groups.set(p.module, []);
    groups.get(p.module)!.push(p);
  }
  return Array.from(groups.entries());
}

export function RoleEditorDialog({
  role,
  allPermissions,
  initialPermissionIds,
  onClose,
}: {
  role: WorkspaceRole | null;
  allPermissions: Permission[];
  initialPermissionIds: string[];
  onClose: () => void;
}) {
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [selected, setSelected] = useState<Set<string>>(new Set(initialPermissionIds));
  const [showPreview, setShowPreview] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const grouped = useMemo(() => groupByModule(allPermissions), [allPermissions]);
  const selectedPermissions = useMemo(() => allPermissions.filter((p) => selected.has(p.id)), [allPermissions, selected]);
  const sensitiveSelected = selectedPermissions.filter((p) => p.is_sensitive);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function setModule(modulePermissions: Permission[], mode: "all" | "none" | "read") {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const p of modulePermissions) {
        if (mode === "none") next.delete(p.id);
        else if (mode === "all") next.add(p.id);
        else if (mode === "read") {
          if (p.action === "view" || p.action.startsWith("view")) next.add(p.id);
          else next.delete(p.id);
        }
      }
      return next;
    });
  }

  function handleSave() {
    if (!role && !name.trim()) {
      toast.error("Le nom du rôle est requis.");
      return;
    }
    const fd = new FormData();
    if (role) {
      fd.set("roleId", role.id);
    } else {
      fd.set("name", name);
      fd.set("description", description);
    }
    selected.forEach((id) => fd.append("permissionIds", id));

    startTransition(async () => {
      const result = role ? await updateRolePermissions(fd) : await createCustomRole(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(role ? "Permissions mises à jour." : "Rôle créé.");
      router.refresh();
      onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{role ? `Permissions — ${role.name}` : "Créer un rôle personnalisé"}</DialogTitle>
        </DialogHeader>

        {!showPreview ? (
          <div className="space-y-4">
            {!role && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="role-name">Nom</Label>
                  <Input id="role-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Commercial" />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="role-description">Description (facultatif)</Label>
                  <Textarea id="role-description" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
                </div>
              </div>
            )}

            <div className="space-y-3">
              {grouped.map(([module, permissions]) => (
                <div key={module} className="rounded-lg border border-border">
                  <div className="flex items-center justify-between border-b border-border bg-muted/30 px-3 py-1.5">
                    <span className="text-sm font-medium text-foreground">{PERMISSION_MODULE_LABELS[module] ?? module}</span>
                    <div className="flex gap-1">
                      <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setModule(permissions, "read")}>
                        Lecture seule
                      </button>
                      <span className="text-xs text-border">·</span>
                      <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setModule(permissions, "all")}>
                        Tout
                      </button>
                      <span className="text-xs text-border">·</span>
                      <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setModule(permissions, "none")}>
                        Aucun
                      </button>
                    </div>
                  </div>
                  <div className="grid gap-1.5 p-3 sm:grid-cols-2">
                    {permissions.map((p) => (
                      <label key={p.id} className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="mt-0.5 size-3.5"
                          checked={selected.has(p.id)}
                          onChange={() => toggle(p.id)}
                        />
                        <span className="flex items-center gap-1">
                          {p.description}
                          {p.is_sensitive && <ShieldAlert className="size-3 shrink-0 text-warning" />}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button variant="outline" onClick={onClose}>
                Annuler
              </Button>
              <Button onClick={() => setShowPreview(true)}>Aperçu avant enregistrement</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium text-foreground">Ce rôle peut :</p>
              <ul className="mt-1.5 space-y-1 text-sm text-muted-foreground">
                {selectedPermissions.length === 0 && <li>Rien — aucune permission sélectionnée.</li>}
                {selectedPermissions.map((p) => (
                  <li key={p.id}>• {p.description}</li>
                ))}
              </ul>
            </div>
            {sensitiveSelected.length > 0 && (
              <div className="rounded-lg border border-warning/40 bg-warning/10 p-3">
                <p className="flex items-center gap-1.5 text-sm font-medium text-warning">
                  <ShieldAlert className="size-4" />
                  {sensitiveSelected.length} permission{sensitiveSelected.length > 1 ? "s" : ""} sensible{sensitiveSelected.length > 1 ? "s" : ""}
                </p>
                <ul className="mt-1 space-y-0.5 text-xs text-warning">
                  {sensitiveSelected.map((p) => (
                    <li key={p.id}>• {p.description}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button variant="outline" onClick={() => setShowPreview(false)}>
                Retour
              </Button>
              <Button onClick={handleSave} disabled={isPending}>
                Confirmer et enregistrer
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
