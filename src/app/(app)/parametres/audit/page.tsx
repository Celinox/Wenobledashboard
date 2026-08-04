import { requireActiveWorkspace } from "@/lib/workspace/session";
import { can } from "@/lib/permissions/service";
import { getPermissionAuditLog } from "@/lib/permissions/queries";
import { AUDIT_ACTION_LABELS } from "@/lib/permissions/types";

export default async function ParametresAuditPage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const decision = await can(supabase, workspace.id, user.id, "audit.view");
  if (!decision.allowed) {
    return (
      <div className="p-8">
        <p className="text-sm text-muted-foreground">Seuls les rôles autorisés peuvent consulter le journal d&apos;audit.</p>
      </div>
    );
  }

  const logs = await getPermissionAuditLog(supabase, workspace.id, 150);

  return (
    <div className="space-y-4 p-8">
      <div>
        <h1 className="font-heading text-lg font-semibold">Journal d&apos;audit</h1>
        <p className="text-sm text-muted-foreground">
          Changements de rôles, de permissions et du statut des membres — « {workspace.name} ».
        </p>
      </div>

      {logs.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun événement pour l&apos;instant.</p>
      ) : (
        <div className="space-y-1.5">
          {logs.map((log) => (
            <div key={log.id} className="rounded-lg border border-border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-foreground">{AUDIT_ACTION_LABELS[log.action] ?? log.action}</span>
                <span className="text-xs text-muted-foreground">
                  {new Date(log.created_at).toLocaleString("fr-FR")}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {log.actor?.full_name ?? log.actor?.email ?? "Système"}
                {log.target && <> → {log.target.full_name ?? log.target.email}</>}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
