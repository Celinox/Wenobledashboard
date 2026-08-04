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
import { ClientProjectStatusBadge, PriorityBadge } from "@/lib/client-projects/badges";
import { daysUntil, type ClientProject } from "@/lib/client-projects/types";
import type { ProfileRow } from "@/lib/crm/queries";

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

function clientLabel(client: ClientProject["client"]) {
  if (!client) return "—";
  return client.company || `${client.first_name} ${client.last_name}`;
}

const STATUS_PRESETS = [
  { value: "all", label: "Tous" },
  { value: "active", label: "Actifs" },
  { value: "at_risk", label: "À risque" },
  { value: "done", label: "Terminés" },
] as const;

const ACTIVE_STATUSES = ["to_start", "in_progress", "waiting_client", "in_validation"];

export function ClientProjectsTable({
  projects,
  profiles,
  taskCounts,
}: {
  projects: ClientProject[];
  profiles: ProfileRow[];
  taskCounts: Record<string, { total: number; done: number; blocked: number }>;
}) {
  const [preset, setPreset] = useState<(typeof STATUS_PRESETS)[number]["value"]>("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (preset === "active" && !ACTIVE_STATUSES.includes(p.status)) return false;
      if (preset === "at_risk" && p.status !== "at_risk" && p.status !== "blocked") return false;
      if (preset === "done" && p.status !== "done") return false;
      if (ownerFilter !== "all" && p.project_owner_user_id !== ownerFilter) return false;
      if (search.trim() && !p.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
      return true;
    });
  }, [projects, preset, ownerFilter, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_PRESETS.map((p) => (
          <button
            key={p.value}
            type="button"
            onClick={() => setPreset(p.value)}
            className={`rounded-full border px-3 py-1 text-xs transition-colors ${
              preset === p.value
                ? "border-accent-orange bg-accent-orange text-white"
                : "border-border text-muted-foreground hover:bg-surface-subtle"
            }`}
          >
            {p.label}
          </button>
        ))}
        <Input
          placeholder="Rechercher un projet..."
          className="w-64"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select value={ownerFilter} onValueChange={(v) => setOwnerFilter(v ?? "all")}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="Tous les responsables">
              {(value: string | null) => {
                if (!value || value === "all") return "Tous les responsables";
                const profile = profiles.find((p) => p.id === value);
                return profile ? profile.full_name || profile.email : "Tous les responsables";
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les responsables</SelectItem>
            {profiles.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.full_name || p.email}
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
              <TableHead>Client</TableHead>
              <TableHead>Responsable</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Priorité</TableHead>
              <TableHead>Progression</TableHead>
              <TableHead>Deadline</TableHead>
              <TableHead>Tâches</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((project) => {
              const counts = taskCounts[project.id] ?? { total: 0, done: 0, blocked: 0 };
              const percent = counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0;
              const remaining = daysUntil(project.due_date);
              return (
                <TableRow key={project.id}>
                  <TableCell>
                    <Link href={`/projets-clients/projets/${project.id}`} className="font-medium hover:underline">
                      {project.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm">{clientLabel(project.client)}</TableCell>
                  <TableCell>
                    {project.owner && (
                      <div className="flex items-center gap-2">
                        <Avatar size="sm">
                          {project.owner.avatar_url && <AvatarImage src={project.owner.avatar_url} alt="" />}
                          <AvatarFallback className="bg-accent-orange text-white text-xs">
                            {initials(project.owner.full_name || project.owner.email || "?")}
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-sm">{project.owner.full_name || project.owner.email}</span>
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <ClientProjectStatusBadge status={project.status} />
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
                    {project.due_date ? (
                      <>
                        {new Date(project.due_date).toLocaleDateString("fr-FR")}
                        {remaining !== null && remaining < 0 && (
                          <span className="ml-1 text-destructive">({Math.abs(remaining)}j de retard)</span>
                        )}
                      </>
                    ) : (
                      "—"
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
