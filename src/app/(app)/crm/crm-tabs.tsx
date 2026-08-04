"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const tabs = [
  { href: "/crm/affaires", label: "Affaires" },
  { href: "/crm/prospects", label: "Prospects" },
];

export function CrmTabs() {
  const pathname = usePathname();

  return (
    <div className="mt-4 flex gap-6">
      {tabs.map((tab) => {
        const active = pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "border-b-2 pb-3 text-sm font-medium transition-colors",
              active
                ? "border-accent-orange text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
