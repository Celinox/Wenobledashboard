import { requireActiveWorkspace } from "@/lib/workspace/session";
import { can } from "@/lib/permissions/service";
import { getWorkspaceMembersFull, getWorkspaceRoles } from "@/lib/permissions/queries";
import { MembersTable } from "./_components/members-table";
import { InviteMemberDialog } from "./_components/invite-member-dialog";

export default async function ParametresMembresPage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const viewDecision = await can(supabase, workspace.id, user.id, "members.view");
  if (!viewDecision.allowed) {
    return (
      <div className="p-8">
        <p className="text-sm text-muted-foreground">Tu n&apos;as pas l&apos;autorisation de voir les membres de ce workspace.</p>
      </div>
    );
  }

  const [members, roles, canInvite, canAssignRole, canSuspend, canRemove] = await Promise.all([
    getWorkspaceMembersFull(supabase, workspace.id),
    getWorkspaceRoles(supabase, workspace.id),
    can(supabase, workspace.id, user.id, "members.invite"),
    can(supabase, workspace.id, user.id, "members.role.assign"),
    can(supabase, workspace.id, user.id, "members.suspend"),
    can(supabase, workspace.id, user.id, "members.remove"),
  ]);

  const activeRoles = roles.filter((r) => r.is_active);

  return (
    <div className="space-y-4 p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-lg font-semibold">Membres</h1>
          <p className="text-sm text-muted-foreground">
            Membres du workspace « {workspace.name} », leur rôle et leur statut d&apos;accès.
          </p>
        </div>
        {canInvite.allowed && <InviteMemberDialog roles={activeRoles} />}
      </div>

      <MembersTable
        members={members}
        roles={activeRoles}
        currentUserId={user.id}
        canAssignRole={canAssignRole.allowed}
        canSuspend={canSuspend.allowed}
        canRemove={canRemove.allowed}
      />
    </div>
  );
}
