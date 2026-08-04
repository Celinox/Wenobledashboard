import { requireActiveWorkspace } from "@/lib/workspace/session";
import { can } from "@/lib/permissions/service";
import { getAllPermissions, getRolePermissions, getWorkspaceRoles } from "@/lib/permissions/queries";
import { RolesList } from "./_components/roles-list";

export default async function ParametresRolesPage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const manageDecision = await can(supabase, workspace.id, user.id, "roles.manage");
  if (!manageDecision.allowed) {
    return (
      <div className="p-8">
        <p className="text-sm text-muted-foreground">Seuls les administrateurs peuvent gérer les rôles et permissions.</p>
      </div>
    );
  }

  const [roles, allPermissions] = await Promise.all([
    getWorkspaceRoles(supabase, workspace.id),
    getAllPermissions(supabase),
  ]);

  const activeRoles = roles.filter((r) => r.is_active);
  const rolePermissions = await Promise.all(
    activeRoles.map(async (role) => ({
      roleId: role.id,
      permissionIds: (await getRolePermissions(supabase, role.id)).map((rp) => rp.permission_id),
    }))
  );
  const grantedByRole = Object.fromEntries(rolePermissions.map((r) => [r.roleId, r.permissionIds]));

  return (
    <div className="space-y-4 p-8">
      <div>
        <h1 className="font-heading text-lg font-semibold">Rôles et permissions</h1>
        <p className="text-sm text-muted-foreground">
          Chaque rôle accorde un ensemble précis de permissions. Les rôles système ne peuvent pas être supprimés, mais
          leurs permissions (hors Propriétaire) restent modifiables.
        </p>
      </div>

      <RolesList roles={activeRoles} allPermissions={allPermissions} grantedByRole={grantedByRole} />
    </div>
  );
}
