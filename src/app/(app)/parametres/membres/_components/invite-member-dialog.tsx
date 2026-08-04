"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { WorkspaceRole } from "@/lib/permissions/types";
import { inviteMember } from "@/lib/permissions/actions";

export function InviteMemberDialog({ roles }: { roles: WorkspaceRole[] }) {
  const [open, setOpen] = useState(false);
  const assignableRoles = roles.filter((r) => r.role_key !== "owner");
  const [roleId, setRoleId] = useState(assignableRoles.find((r) => r.role_key === "member")?.id ?? assignableRoles[0]?.id ?? "");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    formData.set("roleId", roleId);
    startTransition(async () => {
      const result = await inviteMember(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Membre ajouté au workspace.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button><UserPlus className="size-4" />Inviter</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Inviter un membre</DialogTitle>
        </DialogHeader>
        <form action={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="invite-email">E-mail</Label>
            <Input id="invite-email" name="email" type="email" placeholder="prenom.nom@wenoble.fr" required />
            <p className="text-xs text-muted-foreground">
              Le compte doit déjà exister côté Supabase (créé par un administrateur) — cette invitation rattache un
              utilisateur existant au workspace, elle ne crée pas de nouveau compte.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invite-role">Rôle</Label>
            <Select value={roleId} onValueChange={(v) => v && setRoleId(v)}>
              <SelectTrigger id="invite-role" className="w-full">
                <SelectValue placeholder="Choisir un rôle">
                  {(value: string | null) => assignableRoles.find((r) => r.id === value)?.name ?? "Choisir un rôle"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {assignableRoles.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" disabled={isPending || !roleId} className="w-full">
            Ajouter au workspace
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
