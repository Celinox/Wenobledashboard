import { requireActiveWorkspace } from "@/lib/workspace/session";
import { can } from "@/lib/permissions/service";
import { getAuditLogs, getAuditActiveActors, getAuditModules } from "@/lib/audit/queries";
import { AuditLogFilters } from "./_components/audit-log-filters";
import { AuditLogTable } from "./_components/audit-log-table";

const PAGE_SIZE = 50;

export default async function JournalActivitePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; module?: string; actor?: string; source?: string; period?: string }>;
}) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const params = await searchParams;

  const [viewDecision, sensitiveDecision] = await Promise.all([
    can(supabase, workspace.id, user.id, "audit.view"),
    can(supabase, workspace.id, user.id, "audit.view_sensitive"),
  ]);

  if (!viewDecision.allowed) {
    return (
      <div className="p-8">
        <p className="text-sm text-muted-foreground">Seuls les rôles autorisés peuvent consulter le journal d&apos;activité.</p>
      </div>
    );
  }

  const page = Math.max(1, Number(params.page) || 1);

  let dateFrom: string | undefined;
  const now = new Date();
  if (params.period === "today") dateFrom = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  else if (params.period === "7d") dateFrom = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  else if (params.period === "30d") dateFrom = new Date(now.getTime() - 30 * 86_400_000).toISOString();

  const filters = {
    search: params.search || undefined,
    module: params.module || undefined,
    actorUserId: params.actor || undefined,
    sourceCategory: (params.source as "human" | "automation" | "integration" | "system" | undefined) || undefined,
    dateFrom,
  };

  const [{ logs, total }, actors, modules] = await Promise.all([
    getAuditLogs(supabase, workspace.id, filters, page, PAGE_SIZE),
    getAuditActiveActors(supabase, workspace.id),
    getAuditModules(supabase, workspace.id),
  ]);

  return (
    <div className="space-y-4 p-8">
      <div>
        <h1 className="font-heading text-lg font-semibold">Journal d&apos;activité</h1>
        <p className="text-sm text-muted-foreground">
          Qui a fait quoi, quand, et comment — « {workspace.name} ». {total} événement{total > 1 ? "s" : ""}.
        </p>
      </div>

      <AuditLogFilters actors={actors} modules={modules} />

      {logs.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Aucun événement pour ces filtres.
        </p>
      ) : (
        <AuditLogTable logs={logs} page={page} pageSize={PAGE_SIZE} total={total} canViewSensitive={sensitiveDecision.allowed} />
      )}
    </div>
  );
}
