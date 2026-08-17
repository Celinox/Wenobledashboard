import { requireTicketWorkspaceAccess } from "@/lib/tickets/permissions";
import { listWorkspaceTickets, getWorkspaceMembersForAssignment } from "@/lib/tickets/queries";
import { SupportKanbanBoard } from "./_components/support-kanban-board";
import { SupportTicketsList } from "./_components/support-tickets-list";
import { SupportFilters } from "./_components/support-filters";

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; assignee?: string; status?: string; priority?: string; type?: string }>;
}) {
  const { view, assignee, status, priority, type } = await searchParams;
  const { supabase, workspace, user } = await requireTicketWorkspaceAccess();

  const [tickets, members] = await Promise.all([
    listWorkspaceTickets(supabase, workspace.id, {
      assigneeUserId: assignee === "unassigned" ? "unassigned" : assignee || undefined,
      internalStatus: status || undefined,
      priorityInternal: priority || undefined,
      type: type || undefined,
      excludeClosed: view !== "liste" && !status,
    }),
    getWorkspaceMembersForAssignment(supabase, workspace.id),
  ]);

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-lg font-semibold text-foreground">Support</h1>
          <p className="text-sm text-muted-foreground">{tickets.length} ticket{tickets.length > 1 ? "s" : ""}</p>
        </div>
      </div>

      <SupportFilters members={members} currentUserId={user.id} />

      {view === "liste" ? <SupportTicketsList tickets={tickets} /> : <SupportKanbanBoard tickets={tickets} />}
    </div>
  );
}
