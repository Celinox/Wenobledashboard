"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ProjectStatusBadge, PriorityBadge } from "@/lib/internal-projects/badges";
import { PROJECT_STATUS_LABELS, daysUntil, type InternalProject } from "@/lib/internal-projects/types";
import type { ProfileRow } from "@/lib/crm/queries";

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

export function ProjectsTable({
  projects,
  profiles,
  taskCounts,
}: {
  projects: InternalProject[];
  profiles: ProfileRow[];
  taskCounts: Record<string, { total: number; done: number; blocked: number; overdue: number }>;
}) {
  const [driFilter, setDriFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (driFilter !== "all" && p.dri_user_id !== driFilter) return false;
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (search.trim() && !p.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
      return true;
    });
  }, [projects, driFilter, statusFilter, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder="Rechercher un projet..."
          className="w-64"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select value={driFilter} onValueChange={(v) => setDriFilter(v ?? "all")}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Tous les DRI">
              {(value: string | null) => {
                if (!value || value === "all") return "Tous les DRI";
                const profile = profiles.find((p) => p.id === value);
                return profile ? profile.full_name || profile.email : "Tous les DRI";
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les DRI</SelectItem>
            {profiles.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.full_name || p.email}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "all")}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Tous les statuts">
              {(value: string | null) =>
                !value || value === "all"
                  ? "Tous les statuts"
                  : PROJECT_STATUS_LABELS[value as keyof typeof PROJECT_STATUS_LABELS]
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            {Object.entries(PROJECT_STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-x-auto rounded-md border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Projet</TableHead>
              <TableHead>DRI</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Priorité</TableHead>
              <TableHead>Progression</TableHead>
              <TableHead>Échéance</TableHead>
              <TableHead>Jours restants</TableHead>
              <TableHead>Tâches</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((project) => {
              const counts = taskCounts[project.id] ?? { total: 0, done: 0, blocked: 0, overdue: 0 };
              const percent = counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0;
              const remaining = daysUntil(project.due_date);
              return (
                <TableRow key={project.id}>
                  <TableCell>
                    <Link href={`/projets-internes/projets/${project.id}`} className="font-medium hover:underline">
                      {project.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {project.dri && (
                      <div className="flex items-center gap-2">
                        <Avatar size="sm">
                          {project.dri.avatar_url && <AvatarImage src={project.dri.avatar_url} alt="" />}
                          <AvatarFallback className="bg-accent-orange text-white text-xs">
                            {initials(project.dri.full_name || project.dri.email || "?")}
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-sm">{project.dri.full_name || project.dri.email}</span>
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <ProjectStatusBadge status={project.status} />
                  </TableCell>
                  <TableCell>
                    <PriorityBadge priority={project.priority} />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-subtle">
                        <div className="h-full bg-accent-orange" style={{ width: `${percent}%` }} />
                      </div>
                      <span className="text-xs text-muted-foreground">{percent}%</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {project.due_date ? new Date(project.due_date).toLocaleDateString("fr-FR") : "—"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {remaining === null ? (
                      "—"
                    ) : remaining < 0 ? (
                      <span className="text-destructive">{Math.abs(remaining)}j de retard</span>
                    ) : (
                      `${remaining}j`
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {counts.done}/{counts.total}
                    {counts.blocked > 0 && <span className="ml-1 text-destructive">· {counts.blocked} bloquée(s)</span>}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
