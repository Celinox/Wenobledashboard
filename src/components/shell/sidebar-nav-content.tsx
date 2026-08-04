"use client";

import { navGroups, topLevelItems, isItemActive } from "./nav-config";
import { NavGroupExpanded, NavLink } from "./nav-group";

// Contenu de navigation partagé entre la barre déployée (desktop) et le
// tiroir mobile — une seule source de données, jamais deux implémentations
// divergentes (section 2 du chantier Connexions, même principe ici).
export function SidebarNavContent({
  pathname,
  openGroups,
  onToggleGroup,
  onNavigate,
}: {
  pathname: string;
  openGroups: Record<string, boolean>;
  onToggleGroup: (groupId: string) => void;
  onNavigate?: () => void;
}) {
  return (
    <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-2">
      <div className="space-y-1">
        {topLevelItems.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            label={item.label}
            icon={item.icon}
            active={isItemActive(pathname, item.href)}
            onNavigate={onNavigate}
          />
        ))}
      </div>

      {navGroups.map((group) => (
        <NavGroupExpanded
          key={group.id}
          group={group}
          pathname={pathname}
          open={Boolean(openGroups[group.id])}
          onToggle={() => onToggleGroup(group.id)}
          onNavigate={onNavigate}
        />
      ))}
    </nav>
  );
}
