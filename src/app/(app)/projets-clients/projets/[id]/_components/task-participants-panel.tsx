"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TASK_MEMBER_ROLE_LABELS, type ClientProjectTaskMember, type TaskMemberRole } from "@/lib/client-projects/types";
import type { ProfileRow } from "@/lib/crm/queries";
import { addTaskParticipant, removeTaskParticipant, updateTaskParticipantRole } from "@/lib/client-projects/actions";

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

export function TaskParticipantsPanel({
  taskId,
  projectId,
  members,
  profiles,
  onChanged,
}: {
  taskId: string;
  projectId: string;
  members: ClientProjectTaskMember[];
  profiles: ProfileRow[];
  onChanged: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedRole, setSelectedRole] = useState<TaskMemberRole>("contributor");

  const availableProfiles = profiles.filter((p) => !members.some((m) => m.user_id === p.id));

  function handleAdd() {
    if (!selectedUserId) {
      toast.error("Choisis un membre.");
      return;
    }
    const fd = new FormData();
    fd.set("taskId", taskId);
    fd.set("projectId", projectId);
    fd.set("userId", selectedUserId);
    fd.set("role", selectedRole);
    startTransition(async () => {
      const result = await addTaskParticipant(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Participant ajouté.");
      setOpen(false);
      setSelectedUserId("");
      onChanged();
    });
  }

  function handleRemove(id: string) {
    const fd = new FormData();
    fd.set("id", id);
    fd.set("taskId", taskId);
    fd.set("projectId", projectId);
    startTransition(async () => {
      const result = await removeTaskParticipant(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      onChanged();
    });
  }

  function handleRoleChange(id: string, role: string) {
    const fd = new FormData();
    fd.set("id", id);
    fd.set("projectId", projectId);
    fd.set("role", role);
    startTransition(async () => {
      const result = await updateTaskParticipantRole(fd);
      if (result?.error) toast.error(result.error);
      else onChanged();
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label>Participants</Label>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button variant="ghost" size="sm"><Plus className="size-4" />Ajouter</Button>} />
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Ajouter un participant</DialogTitle>
            </DialogHeader>
            {availableProfiles.length === 0 ? (
              <p className="text-sm text-muted-foreground">Tous les membres du workspace participent déjà.</p>
            ) : (
              <div className="space-y-4">
                <Select value={selectedUserId} onValueChange={(v) => v && setSelectedUserId(v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choisir un membre">
                      {(value: string | null) => {
                        const p = availableProfiles.find((pr) => pr.id === value);
                        return p ? p.full_name || p.email : "Choisir un membre";
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {availableProfiles.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.full_name || p.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={selectedRole} onValueChange={(v) => v && setSelectedRole(v as TaskMemberRole)}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Rôle">
                      {(value: string | null) => TASK_MEMBER_ROLE_LABELS[(value as TaskMemberRole) ?? "contributor"]}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TASK_MEMBER_ROLE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button onClick={handleAdd} disabled={isPending} className="w-full">
                  Ajouter
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>

      {members.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun participant pour l&apos;instant.</p>
      ) : (
        <div className="space-y-1.5">
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-2 rounded-md border border-border p-2 text-sm">
              <Avatar size="sm">
                {m.user?.avatar_url && <AvatarImage src={m.user.avatar_url} alt="" />}
                <AvatarFallback className="bg-accent-purple text-[10px] text-white">
                  {initials(m.user?.full_name || m.user?.email || "?")}
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1 truncate">{m.user?.full_name || m.user?.email}</span>
              <Select value={m.role} onValueChange={(v) => v && handleRoleChange(m.id, v)} disabled={isPending}>
                <SelectTrigger className="w-36">
                  <SelectValue placeholder="Rôle">
                    {(value: string | null) => TASK_MEMBER_ROLE_LABELS[(value as TaskMemberRole) ?? "contributor"]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TASK_MEMBER_ROLE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <button type="button" onClick={() => handleRemove(m.id)} disabled={isPending}>
                <X className="size-3.5 text-muted-foreground hover:text-destructive" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="text-sm font-medium text-foreground">{children}</p>;
}
