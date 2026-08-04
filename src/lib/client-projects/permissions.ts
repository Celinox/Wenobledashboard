import type { WorkspaceMemberRole } from "@/lib/workspace/types";

// Même règle que les projets internes : un owner/admin du workspace voit
// tous les projets clients, y compris confidentiels. Les autres rôles ne
// voient un projet confidentiel que s'ils y sont explicitement rattachés
// (responsable ou membre).
export function canSeeAllConfidentialClientProjects(role: WorkspaceMemberRole) {
  return role === "owner" || role === "admin";
}
