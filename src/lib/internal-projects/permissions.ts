import type { WorkspaceMemberRole } from "@/lib/workspace/types";

// Un owner/admin du workspace voit tous les projets, y compris confidentiels
// (RH, finance, direction...) — les autres rôles ne voient un projet
// confidentiel que s'ils y sont explicitement rattachés (DRI, DRI suppléant
// ou membre).
export function canSeeAllConfidentialProjects(role: WorkspaceMemberRole) {
  return role === "owner" || role === "admin";
}
