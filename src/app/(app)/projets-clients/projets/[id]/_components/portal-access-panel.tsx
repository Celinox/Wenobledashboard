"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Approval, PortalMember, PortalMemberRole } from "@/lib/portal/types";
import { APPROVAL_STATUS_LABELS, PORTAL_MEMBER_ROLE_LABELS, PORTAL_MEMBER_STATUS_LABELS } from "@/lib/portal/types";
import {
  changePortalContactRole,
  createApprovalRequest,
  invitePortalContact,
  reactivatePortalContact,
  removePortalContact,
  suspendPortalContact,
} from "@/lib/portal/actions";

function MemberRow({ member, projectId }: { member: PortalMember; projectId: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const name = member.portal_user ? [member.portal_user.first_name, member.portal_user.last_name].filter(Boolean).join(" ") : null;

  function changeRole(role: string) {
    const fd = new FormData();
    fd.set("memberId", member.id);
    fd.set("projectId", projectId);
    fd.set("role", role);
    startTransition(async () => {
      const result = await changePortalContactRole(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function act(action: typeof suspendPortalContact) {
    const fd = new FormData();
    fd.set("memberId", member.id);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await action(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">{name || member.invited_email}</p>
        <p className="truncate text-xs text-muted-foreground">
          {member.invited_email} · {PORTAL_MEMBER_STATUS_LABELS[member.status]}
          {member.last_accessed_at && <> · dernière connexion {new Date(member.last_accessed_at).toLocaleDateString("fr-FR")}</>}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Select value={member.role} onValueChange={(v) => v && changeRole(v)} disabled={isPending || member.status === "removed"}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Rôle">{(v: string | null) => PORTAL_MEMBER_ROLE_LABELS[(v as PortalMemberRole) ?? member.role]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(PORTAL_MEMBER_ROLE_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {member.status !== "removed" && (
          <>
            <Button variant="outline" size="sm" onClick={() => act(member.status === "suspended" ? reactivatePortalContact : suspendPortalContact)} disabled={isPending}>
              {member.status === "suspended" ? "Réactiver" : "Suspendre"}
            </Button>
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => act(removePortalContact)} disabled={isPending}>
              Retirer
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function InviteForm({ projectId }: { projectId: string }) {
  const [role, setRole] = useState<PortalMemberRole>("contributor");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    formData.set("projectId", projectId);
    formData.set("role", role);
    startTransition(async () => {
      const result = await invitePortalContact(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Contact invité.");
        router.refresh();
      }
    });
  }

  return (
    <form action={handleSubmit} className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-3">
      <div className="flex-1 space-y-1.5">
        <label className="text-xs font-medium text-muted-foreground" htmlFor="portal-invite-email">
          E-mail
        </label>
        <Input id="portal-invite-email" name="email" type="email" placeholder="contact@client.fr" required />
      </div>
      <Select value={role} onValueChange={(v) => v && setRole(v as PortalMemberRole)}>
        <SelectTrigger className="w-44">
          <SelectValue placeholder="Rôle">{(v: string | null) => PORTAL_MEMBER_ROLE_LABELS[(v as PortalMemberRole) ?? "contributor"]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {Object.entries(PORTAL_MEMBER_ROLE_LABELS).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="submit" disabled={isPending}>
        <Plus className="size-4" />
        Inviter
      </Button>
    </form>
  );
}

function NewApprovalForm({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    formData.set("projectId", projectId);
    startTransition(async () => {
      const result = await createApprovalRequest(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Demande de validation envoyée.");
        setOpen(false);
        router.refresh();
      }
    });
  }

  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Plus className="size-4" />
        Demander une validation
      </Button>
    );
  }

  return (
    <form action={handleSubmit} className="space-y-2 rounded-lg border border-border p-3">
      <Input name="title" placeholder="Titre (ex. Validation des maquettes V2)" required />
      <Textarea name="description" placeholder="Description (facultatif)" rows={2} />
      <Input name="dueDate" type="date" />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          Envoyer au client
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Annuler
        </Button>
      </div>
    </form>
  );
}

export function PortalAccessPanel({ projectId, members, approvals }: { projectId: string; members: PortalMember[]; approvals: Approval[] }) {
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-2 text-sm font-semibold text-foreground">Contacts client</h3>
        <div className="space-y-2">
          <InviteForm projectId={projectId} />
          {members.map((m) => (
            <MemberRow key={m.id} member={m} projectId={projectId} />
          ))}
          {members.length === 0 && <p className="text-sm text-muted-foreground">Aucun contact invité pour l&apos;instant.</p>}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-foreground">Demandes de validation</h3>
        <div className="space-y-2">
          <NewApprovalForm projectId={projectId} />
          {approvals.map((a) => (
            <div key={a.id} className="rounded-lg border border-border p-3 text-sm">
              <div className="flex items-center justify-between">
                <p className="font-medium text-foreground">{a.title}</p>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{APPROVAL_STATUS_LABELS[a.status]}</span>
              </div>
              {a.due_date && <p className="text-xs text-muted-foreground">Échéance : {new Date(a.due_date).toLocaleDateString("fr-FR")}</p>}
            </div>
          ))}
          {approvals.length === 0 && <p className="text-sm text-muted-foreground">Aucune demande de validation.</p>}
        </div>
      </section>
    </div>
  );
}
