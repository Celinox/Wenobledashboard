"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ListTodo } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/crm/empty-state";
import { ProjectStatusBadge } from "@/lib/internal-projects/badges";
import {
  TASK_STATUS_LABELS,
  PRIORITY_LABELS,
  daysUntil,
  isOverdue,
  computeProjectProgress,
  type InternalTask,
  type InternalProject,
  type TaskStatus,
  type Priority,
} from "@/lib/internal-projects/types";
import type { ProfileRow } from "@/lib/crm/queries";
import { InternalTaskCard } from "./internal-task-card";
import { CreateTaskDialog } from "../../../projets-internes/projets/[id]/_components/create-task-dialog";

type ViewMode = "priorites" | "liste" | "projet";
type QuickFilter = "all" | "today" | "in_progress" | "overdue" | "blocked" | "week" | "dri";

function startOfDay(d: Date) {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function isSameDay(a: Date, b: Date) {
  return a.getTime() === b.getTime();
}

export function InternalWorkView({
  tasks,
  driProjects,
  allProjects,
  profiles,
}: {
  tasks: InternalTask[];
  driProjects: InternalProject[];
  allProjects: InternalProject[];
  profiles: ProfileRow[];
}) {
  const [viewMode, setViewMode] = useState<ViewMode>("priorites");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [statusFilter, setStatusFilter] = useState<TaskStatus | "all">("all");
  const [priorityFilter, setPriorityFilter] = useState<Priority | "all">("all");
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [blockedOnly, setBlockedOnly] = useState(false);

  const filtersActive =
    statusFilter !== "all" || priorityFilter !== "all" || projectFilter !== "all" || blockedOnly;

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (projectFilter !== "all" && t.project_id !== projectFilter) return false;
      if (blockedOnly && t.status !== "blocked") return false;
      return true;
    });
  }, [tasks, statusFilter, priorityFilter, projectFilter, blockedOnly]);

  const today = startOfDay(new Date());

  const buckets = useMemo(() => {
    const blocked: InternalTask[] = [];
    const overdue: InternalTask[] = [];
    const dueToday: InternalTask[] = [];
    const inProgress: InternalTask[] = [];
    const upcoming: InternalTask[] = [];

    for (const t of filteredTasks) {
      if (t.status === "blocked") {
        blocked.push(t);
        continue;
      }
      if (isOverdue(t.due_date, t.status)) {
        overdue.push(t);
        continue;
      }
      if (t.due_date && isSameDay(startOfDay(new Date(t.due_date)), today)) {
        dueToday.push(t);
        continue;
      }
      if (t.status === "in_progress" || t.status === "in_review" || t.status === "on_hold") {
        inProgress.push(t);
        continue;
      }
      const remaining = daysUntil(t.due_date);
      if (remaining !== null && remaining > 0 && remaining <= 14) {
        upcoming.push(t);
      }
    }
    return { blocked, overdue, dueToday, inProgress, upcoming };
  }, [filteredTasks, today]);

  const quickFilteredSections = useMemo(() => {
    switch (quickFilter) {
      case "today":
        return { overdue: [], dueToday: buckets.dueToday, inProgress: [], blocked: [], upcoming: [] };
      case "in_progress":
        return { overdue: [], dueToday: [], inProgress: buckets.inProgress, blocked: [], upcoming: [] };
      case "overdue":
        return { overdue: buckets.overdue, dueToday: [], inProgress: [], blocked: [], upcoming: [] };
      case "blocked":
        return { overdue: [], dueToday: [], inProgress: [], blocked: buckets.blocked, upcoming: [] };
      case "week":
        return { overdue: [], dueToday: [], inProgress: [], blocked: [], upcoming: buckets.upcoming };
      default:
        return buckets;
    }
  }, [quickFilter, buckets]);

  const resetFilters = () => {
    setStatusFilter("all");
    setPriorityFilter("all");
    setProjectFilter("all");
    setBlockedOnly(false);
  };

  const totalCount = tasks.length;

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Mon travail interne</h1>
          <p className="text-sm text-muted-foreground">
            {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} ·{" "}
            {totalCount} tâche{totalCount !== 1 ? "s" : ""} interne{totalCount !== 1 ? "s" : ""} assignée
            {totalCount !== 1 ? "s" : ""}
          </p>
        </div>
        <CreateTaskDialog profiles={profiles} triggerLabel="Créer une tâche interne" />
      </div>

      {/* Résumé rapide — 5 indicateurs cliquables, pas de graphiques */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <StatTile
          label="En cours"
          value={buckets.inProgress.length}
          active={quickFilter === "in_progress"}
          onClick={() => setQuickFilter(quickFilter === "in_progress" ? "all" : "in_progress")}
        />
        <StatTile
          label="Aujourd'hui"
          value={buckets.dueToday.length}
          active={quickFilter === "today"}
          onClick={() => setQuickFilter(quickFilter === "today" ? "all" : "today")}
        />
        <StatTile
          label="En retard"
          value={buckets.overdue.length}
          tone="danger"
          active={quickFilter === "overdue"}
          onClick={() => setQuickFilter(quickFilter === "overdue" ? "all" : "overdue")}
        />
        <StatTile
          label="Bloquées"
          value={buckets.blocked.length}
          tone="danger"
          active={quickFilter === "blocked"}
          onClick={() => setQuickFilter(quickFilter === "blocked" ? "all" : "blocked")}
        />
        <StatTile
          label="Projets DRI"
          value={driProjects.length}
          active={quickFilter === "dri"}
          onClick={() => setQuickFilter(quickFilter === "dri" ? "all" : "dri")}
        />
      </div>

      {/* Filtres rapides */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["all", "Tout"],
            ["today", "Aujourd'hui"],
            ["in_progress", "En cours"],
            ["overdue", "En retard"],
            ["blocked", "Bloquées"],
            ["week", "Cette semaine"],
            ["dri", "DRI"],
          ] as [QuickFilter, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setQuickFilter(value)}
            className={`rounded-full border px-3 py-1 text-xs transition-colors ${
              quickFilter === value
                ? "border-accent-orange bg-accent-orange text-white"
                : "border-border text-muted-foreground hover:bg-surface-subtle"
            }`}
          >
            {label}
          </button>
        ))}

        <div className="ml-auto flex items-center gap-2">
          <Select value={viewMode} onValueChange={(v) => v && setViewMode(v as ViewMode)}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Priorités">
                {(value: string | null) =>
                  value === "liste" ? "Liste" : value === "projet" ? "Par projet" : "Priorités"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="priorites">Priorités</SelectItem>
              <SelectItem value="liste">Liste</SelectItem>
              <SelectItem value="projet">Par projet</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Filtres détaillés */}
      <div className="flex flex-wrap items-center gap-2 border-y border-border py-3">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter((v as TaskStatus) ?? "all")}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Tous les statuts">
              {(value: string | null) =>
                !value || value === "all" ? "Tous les statuts" : TASK_STATUS_LABELS[value as TaskStatus]
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            {Object.entries(TASK_STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={priorityFilter} onValueChange={(v) => setPriorityFilter((v as Priority) ?? "all")}>
          <SelectTrigger className="w-36">
            <SelectValue placeholder="Toutes priorités">
              {(value: string | null) =>
                !value || value === "all" ? "Toutes priorités" : PRIORITY_LABELS[value as Priority]
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes priorités</SelectItem>
            {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={projectFilter} onValueChange={(v) => setProjectFilter(v ?? "all")}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Tous les projets">
              {(value: string | null) => {
                if (!value || value === "all") return "Tous les projets";
                return allProjects.find((p) => p.id === value)?.name ?? "Tous les projets";
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les projets</SelectItem>
            {allProjects.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <button
          type="button"
          onClick={() => setBlockedOnly((v) => !v)}
          className={`rounded-full border px-3 py-1 text-xs transition-colors ${
            blockedOnly
              ? "border-destructive bg-destructive/10 text-destructive"
              : "border-border text-muted-foreground hover:bg-surface-subtle"
          }`}
        >
          Bloquées uniquement
        </button>

        {filtersActive && (
          <button type="button" onClick={resetFilters} className="text-xs text-muted-foreground hover:underline">
            Réinitialiser les filtres
          </button>
        )}
      </div>

      {viewMode === "priorites" && (
        <PrioritesView sections={quickFilteredSections} driProjects={driProjects} />
      )}
      {viewMode === "liste" && <ListeView tasks={filteredTasks} />}
      {viewMode === "projet" && <ParProjetView tasks={filteredTasks} allProjects={allProjects} />}
    </div>
  );
}

function StatTile({
  label,
  value,
  active,
  tone,
  onClick,
}: {
  label: string;
  value: number;
  active: boolean;
  tone?: "danger";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md border p-3 text-left transition-colors ${
        active ? "border-accent-orange bg-accent-orange/10" : "border-border hover:bg-surface-subtle"
      }`}
    >
      <p className={`text-2xl font-bold ${tone === "danger" && value > 0 ? "text-destructive" : "text-foreground"}`}>
        {value}
      </p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </button>
  );
}

function PrioritesView({
  sections,
  driProjects,
}: {
  sections: { overdue: InternalTask[]; dueToday: InternalTask[]; inProgress: InternalTask[]; blocked: InternalTask[]; upcoming: InternalTask[] };
  driProjects: InternalProject[];
}) {
  const nothingAtAll =
    sections.overdue.length === 0 &&
    sections.dueToday.length === 0 &&
    sections.inProgress.length === 0 &&
    sections.blocked.length === 0 &&
    sections.upcoming.length === 0;

  if (nothingAtAll && driProjects.length === 0) {
    return (
      <EmptyState
        icon={ListTodo}
        title="Tout est à jour"
        description="Aucune tâche interne n'attire ton attention pour le moment."
      />
    );
  }

  return (
    <div className="space-y-6">
      {sections.overdue.length > 0 && (
        <Section title="En retard" count={sections.overdue.length} tone="danger">
          {sections.overdue.map((t) => (
            <InternalTaskCard key={t.id} task={t} />
          ))}
        </Section>
      )}

      <Section title="Aujourd'hui" count={sections.dueToday.length}>
        {sections.dueToday.length > 0 ? (
          sections.dueToday.map((t) => <InternalTaskCard key={t.id} task={t} />)
        ) : (
          <p className="text-sm text-muted-foreground">Aucune tâche interne n&apos;est prévue aujourd&apos;hui.</p>
        )}
      </Section>

      <Section title="En cours" count={sections.inProgress.length}>
        {sections.inProgress.length > 0 ? (
          sections.inProgress.map((t) => <InternalTaskCard key={t.id} task={t} />)
        ) : (
          <p className="text-sm text-muted-foreground">Tu n&apos;as aucune tâche interne en cours.</p>
        )}
      </Section>

      {sections.blocked.length > 0 && (
        <Section title="Bloquées" count={sections.blocked.length} tone="danger">
          {sections.blocked.map((t) => (
            <InternalTaskCard key={t.id} task={t} />
          ))}
        </Section>
      )}

      {sections.upcoming.length > 0 && (
        <Section title="À venir (14 jours)" count={sections.upcoming.length}>
          {sections.upcoming.slice(0, 5).map((t) => (
            <InternalTaskCard key={t.id} task={t} />
          ))}
        </Section>
      )}

      <Section title="Projets dont je suis DRI" count={driProjects.length}>
        {driProjects.length > 0 ? (
          <div className="space-y-2">
            {driProjects.map((p) => (
              <Link
                key={p.id}
                href={`/projets-internes/projets/${p.id}`}
                className="flex items-center justify-between rounded-md border border-border p-3 hover:bg-surface-subtle"
              >
                <div>
                  <p className="text-sm font-medium text-foreground">{p.name}</p>
                  {p.due_date && (
                    <p className="text-xs text-muted-foreground">
                      Échéance : {new Date(p.due_date).toLocaleDateString("fr-FR")}
                    </p>
                  )}
                </div>
                <ProjectStatusBadge status={p.status} />
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Tu n&apos;es DRI d&apos;aucun projet actif pour le moment.</p>
        )}
      </Section>
    </div>
  );
}

function Section({
  title,
  count,
  tone,
  children,
}: {
  title: string;
  count: number;
  tone?: "danger";
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium text-foreground">
        {title} <span className={tone === "danger" && count > 0 ? "text-destructive" : "text-muted-foreground"}>({count})</span>
      </h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function ListeView({ tasks }: { tasks: InternalTask[] }) {
  if (tasks.length === 0) {
    return <EmptyState icon={ListTodo} title="Aucune tâche" description="Aucune tâche ne correspond à ces filtres." />;
  }
  return (
    <div className="space-y-2">
      {tasks.map((t) => (
        <InternalTaskCard key={t.id} task={t} />
      ))}
    </div>
  );
}

function ParProjetView({ tasks, allProjects }: { tasks: InternalTask[]; allProjects: InternalProject[] }) {
  const grouped = useMemo(() => {
    const map = new Map<string, InternalTask[]>();
    const noProject: InternalTask[] = [];
    for (const t of tasks) {
      if (!t.project_id) {
        noProject.push(t);
        continue;
      }
      const list = map.get(t.project_id) ?? [];
      list.push(t);
      map.set(t.project_id, list);
    }
    return { map, noProject };
  }, [tasks]);

  if (tasks.length === 0) {
    return <EmptyState icon={ListTodo} title="Aucune tâche" description="Aucune tâche ne correspond à ces filtres." />;
  }

  return (
    <div className="space-y-6">
      {Array.from(grouped.map.entries()).map(([projectId, projectTasks]) => {
        const project = allProjects.find((p) => p.id === projectId);
        const progress = computeProjectProgress(projectTasks);
        return (
          <section key={projectId} className="space-y-2">
            <div className="flex items-center justify-between">
              <Link
                href={`/projets-internes/projets/${projectId}`}
                className="text-sm font-medium text-foreground hover:underline"
              >
                {project?.name ?? "Projet"}
              </Link>
              <span className="text-xs text-muted-foreground">
                {progress.done}/{progress.totalActive} tâches · {progress.percent}%
              </span>
            </div>
            <div className="space-y-2">
              {projectTasks.map((t) => (
                <InternalTaskCard key={t.id} task={t} />
              ))}
            </div>
          </section>
        );
      })}

      {grouped.noProject.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-foreground">Sans projet</h2>
          <div className="space-y-2">
            {grouped.noProject.map((t) => (
              <InternalTaskCard key={t.id} task={t} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
