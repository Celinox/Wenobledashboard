"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { MoreHorizontal } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { WorkspaceMemberFull, WorkspaceRole } from "@/lib/permissions/types";
import { changeMemberRole, reactivateMember, removeMember, suspendMember } from "@/lib/permissions/actions";

const STATUS_LABELS: Record<string, string> = { invited: "Invité", active: "Actif", suspended: "Suspendu", removed: "Retiré" };
const STATUS_STYLES: Record<string, string> = {
  invited: "bg-muted text-muted-foreground",
  active: "bg-success/15 text-success",
  suspended: "bg-warning/15 text-warning",
  removed: "bg-destructive/15 text-destructive",
};

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

export function MembersTable({
  members,
  roles,
  currentUserId,
  canAssignRole,
  canSuspend,
  canRemove,
}: {
  members: WorkspaceMemberFull[];
  roles: WorkspaceRole[];
  currentUserId: string;
  canAssignRole: boolean;
  canSuspend: boolean;
  canRemove: boolean;
}) {
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [isPending, startTransition] = useTransition();
  const [confirmRemove, setConfirmRemove] = useState<WorkspaceMemberFull | null>(null);

  const filtered = useMemo(
    () =>
      members.filter((m) => {
        if (roleFilter !== "all" && m.role !== roleFilter) return false;
        if (statusFilter !== "all" && m.status !== statusFilter) return false;
        return true;
      }),
    [members, roleFilter, statusFilter]
  );

  function handleRoleChange(memberId: string, roleId: string) {
    const fd = new FormData();
    fd.set("memberId", memberId);
    fd.set("roleId", roleId);
    startTransition(async () => {
      const result = await changeMemberRole(fd);
      if (result?.error) toast.error(result.error);
      else toast.success("Rôle mis à jour.");
    });
  }

  function handleSuspend(member: WorkspaceMemberFull) {
    const fd = new FormData();
    fd.set("memberId", member.id);
    startTransition(async () => {
      const action = member.status === "suspended" ? reactivateMember : suspendMember;
      const result = await action(fd);
      if (result?.error) toast.error(result.error);
      else toast.success(member.status === "suspended" ? "Membre réactivé." : "Membre suspendu.");
    });
  }

  function handleRemove() {
    if (!confirmRemove) return;
    const fd = new FormData();
    fd.set("memberId", confirmRemove.id);
    startTransition(async () => {
      const result = await removeMember(fd);
      if (result?.error) toast.error(result.error);
      else toast.success("Membre retiré.");
      setConfirmRemove(null);
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Select value={roleFilter} onValueChange={(v) => v && setRoleFilter(v)}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Tous les rôles">{(v: string | null) => (v === "all" || !v ? "Tous les rôles" : roles.find((r) => r.role_key === v)?.name ?? v)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les rôles</SelectItem>
            {roles.map((r) => (
              <SelectItem key={r.id} value={r.role_key ?? r.id}>
                {r.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => v && setStatusFilter(v)}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Tous les statuts">{(v: string | null) => (v === "all" || !v ? "Tous les statuts" : STATUS_LABELS[v] ?? v)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-left text-xs font-medium text-muted-foreground">
              <th className="px-4 py-2">Membre</th>
              <th className="px-4 py-2">Statut</th>
              <th className="px-4 py-2">Rôle</th>
              <th className="px-4 py-2">Depuis</th>
              <th className="px-4 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((m) => {
              const name = m.profile?.full_name || m.profile?.email || "?";
              const isSelf = m.user_id === currentUserId;
              const isOwner = m.role === "owner";
              return (
                <tr key={m.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <Avatar size="sm">
                        {m.profile?.avatar_url && <AvatarImage src={m.profile.avatar_url} alt="" />}
                        <AvatarFallback className="bg-accent-purple text-[10px] text-white">{initials(name)}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{name}</p>
                        <p className="truncate text-xs text-muted-foreground">{m.profile?.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[m.status] ?? ""}`}>
                      {STATUS_LABELS[m.status] ?? m.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    {canAssignRole && !isOwner ? (
                      <Select value={m.role_id ?? undefined} onValueChange={(v) => v && handleRoleChange(m.id, v)} disabled={isPending}>
                        <SelectTrigger className="w-40">
                          <SelectValue placeholder={m.role_name ?? m.role}>{() => m.role_name ?? m.role}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {roles.filter((r) => r.role_key !== "owner").map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <span className="text-foreground">{m.role_name ?? m.role}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {new Date(m.joined_at).toLocaleDateString("fr-FR")}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {!isSelf && !isOwner && (canSuspend || canRemove) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {canSuspend && m.status !== "removed" && (
                            <DropdownMenuItem onClick={() => handleSuspend(m)}>
                              {m.status === "suspended" ? "Réactiver" : "Suspendre"}
                            </DropdownMenuItem>
                          )}
                          {canRemove && m.status !== "removed" && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onClick={() => setConfirmRemove(m)}>
                                Retirer du workspace
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                  Aucun membre pour ces filtres.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <AlertDialog open={Boolean(confirmRemove)} onOpenChange={(open) => !open && setConfirmRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Retirer {confirmRemove?.profile?.full_name ?? "ce membre"} du workspace ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette personne perdra immédiatement l&apos;accès. Son historique (tâches, activités, commentaires passés) est conservé.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleRemove} disabled={isPending}>
              Retirer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
