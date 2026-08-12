"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, LayoutGrid, List as ListIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProductivityCategory, ProductivityTask } from "@/lib/productivity/types";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, computeSubtaskProgress } from "@/lib/productivity/types";
import { moveTaskDate } from "@/lib/productivity/actions";
import { mondayOfIso, shiftWeek, weekDaysFromMonday, weekLabel } from "../_lib/week";
import { QuickAddTask } from "./quick-add-task";
import { AddTaskToDay } from "./add-task-to-day";
import { CreateCategoryInline } from "./create-category-inline";
import { TaskRow } from "./task-row";
import { SourceConfirmDialog, type PendingSourceConfirm } from "./source-confirm-dialog";

const DAY_LABELS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

function formatDuration(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

function formatMinutes(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function WeekBoardView({
  boardId,
  tasks,
  categories,
  weekMonday,
  secondsWeek,
  userName,
  activeTimerTaskId,
  canEdit,
  readOnlyLabel,
}: {
  boardId: string;
  tasks: ProductivityTask[];
  categories: ProductivityCategory[];
  weekMonday: string;
  secondsWeek: number;
  userName: string;
  activeTimerTaskId: string | null;
  canEdit: boolean;
  readOnlyLabel?: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"week" | "list">("week");
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dragOverDay, setDragOverDay] = useState<string | null>(null);
  const [pendingSourceConfirm, setPendingSourceConfirm] = useState<PendingSourceConfirm | null>(null);
  // Sans ceci, la tâche déposée restait visuellement dans son ancienne
  // colonne jusqu'à ce que `router.refresh()` ramène les nouvelles props —
  // un "saut" perceptible plutôt qu'un déplacement immédiat (audit UX Ma
  // semaine). `null` = pas de date ("Sans date"), sinon la date cible.
  const [optimisticDate, setOptimisticDate] = useState<Map<string, string | null>>(new Map());
  const today = todayIso();
  const weekDays = weekDaysFromMonday(weekMonday);

  useEffect(() => {
    const stored = window.localStorage.getItem("productivity-week-view-mode");
    if (stored === "list" || stored === "week") setMode(stored);
  }, []);

  function setModeAndPersist(next: "week" | "list") {
    setMode(next);
    window.localStorage.setItem("productivity-week-view-mode", next);
  }

  const topLevel = tasks.filter((t) => !t.parent_task_id);
  const childrenByParent = useMemo(() => {
    const map = new Map<string, ProductivityTask[]>();
    for (const t of tasks) {
      if (t.parent_task_id) {
        if (!map.has(t.parent_task_id)) map.set(t.parent_task_id, []);
        map.get(t.parent_task_id)!.push(t);
      }
    }
    return map;
  }, [tasks]);

  const active = topLevel.filter((t) => t.status !== "done" && t.status !== "cancelled");
  const overdue = active.filter((t) => t.due_date && t.due_date < today);
  const overdueIds = new Set(overdue.map((t) => t.id));

  function effectivePlannedDate(t: ProductivityTask): string | null {
    return optimisticDate.has(t.id) ? optimisticDate.get(t.id)! : t.planned_date;
  }

  const byDay = new Map<string, ProductivityTask[]>();
  for (const day of weekDays) byDay.set(day, []);
  const noDate: ProductivityTask[] = [];
  for (const t of active) {
    if (overdueIds.has(t.id)) continue;
    const plannedDate = effectivePlannedDate(t);
    if (plannedDate && byDay.has(plannedDate)) byDay.get(plannedDate)!.push(t);
    else if (!plannedDate) noDate.push(t);
  }

  const weekTaskIds = new Set([...weekDays.flatMap((d) => byDay.get(d) ?? []), ...noDate].map((t) => t.id));
  const estimatedMinutesWeek = active.filter((t) => weekTaskIds.has(t.id) && t.estimated_minutes != null).reduce((sum, t) => sum + (t.estimated_minutes ?? 0), 0);
  const doneThisWeek = topLevel.filter((t) => t.status === "done" && t.completed_at && t.completed_at.slice(0, 10) >= weekMonday && t.completed_at.slice(0, 10) <= weekDays[6]).length;
  const remainingCount = active.length;

  function navigate(nextMonday: string) {
    router.push(`/productivity?week=${nextMonday}`);
  }

  function persistTaskDate(taskId: string, plannedDate: string | null) {
    // Placé avant tout `await` : la carte change de colonne immédiatement,
    // la sauvegarde part ensuite en arrière-plan (cf. optimisticDate ci-dessus).
    setOptimisticDate((prev) => new Map(prev).set(taskId, plannedDate));
    const fd = new FormData();
    fd.set("taskId", taskId);
    fd.set("boardId", boardId);
    if (plannedDate) fd.set("plannedDate", plannedDate);
    moveTaskDate(fd).then((result) => {
      if (result?.error) {
        toast.error(result.error);
        setOptimisticDate((prev) => {
          const next = new Map(prev);
          next.delete(taskId);
          return next;
        });
        return;
      }
      router.refresh();
      setTimeout(() => {
        setOptimisticDate((prev) => {
          const next = new Map(prev);
          next.delete(taskId);
          return next;
        });
      }, 600);
    });
  }

  function handleDrop(day: string) {
    setDragOverDay(null);
    if (!dragTaskId || !canEdit) return;
    const taskId = dragTaskId;
    setDragTaskId(null);
    const task = tasks.find((t) => t.id === taskId);
    if (!task || effectivePlannedDate(task) === day) return;
    persistTaskDate(taskId, day);
  }

  function renderTask(t: ProductivityTask) {
    return (
      <div
        key={t.id}
        draggable={canEdit}
        onDragStart={() => setDragTaskId(t.id)}
        onDragEnd={() => setDragTaskId(null)}
        className={dragTaskId === t.id ? "opacity-40" : ""}
      >
        <TaskRow
          task={t}
          subtasks={childrenByParent.get(t.id) ?? []}
          boardId={boardId}
          categories={categories}
          activeTimerTaskId={activeTimerTaskId}
          canEdit={canEdit}
          onLinkedClosed={setPendingSourceConfirm}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-lg font-semibold text-foreground">{readOnlyLabel ? `Semaine de ${userName}` : "Ma semaine"}</h1>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon-sm" onClick={() => navigate(shiftWeek(weekMonday, -1))} aria-label="Semaine précédente">
              <ChevronLeft className="size-4" />
            </Button>
            <p className="text-sm text-muted-foreground">{weekLabel(weekMonday)}</p>
            <Button variant="ghost" size="icon-sm" onClick={() => navigate(shiftWeek(weekMonday, 1))} aria-label="Semaine suivante">
              <ChevronRight className="size-4" />
            </Button>
            {weekMonday !== mondayOfIso(today) && (
              <Button variant="outline" size="sm" onClick={() => navigate(mondayOfIso(today))}>
                Aujourd&apos;hui
              </Button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex gap-1.5">
            {[
              { label: "restantes", value: String(remainingCount) },
              { label: "estimé", value: formatMinutes(estimatedMinutesWeek) },
              { label: "enregistré", value: formatDuration(secondsWeek) },
              { label: "terminées", value: String(doneThisWeek) },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-lg border border-border px-2.5 py-1 text-center">
                <p className="text-sm font-semibold text-foreground">{kpi.value}</p>
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{kpi.label}</p>
              </div>
            ))}
          </div>
          <div className="flex rounded-lg border border-border">
            <button type="button" onClick={() => setModeAndPersist("week")} className={`p-1.5 ${mode === "week" ? "bg-accent-orange text-white" : "text-muted-foreground"}`} aria-label="Vue semaine">
              <LayoutGrid className="size-3.5" />
            </button>
            <button type="button" onClick={() => setModeAndPersist("list")} className={`p-1.5 ${mode === "list" ? "bg-accent-orange text-white" : "text-muted-foreground"}`} aria-label="Vue liste">
              <ListIcon className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      {canEdit && !readOnlyLabel && (
        <div className="space-y-2">
          <QuickAddTask boardId={boardId} />
          <CreateCategoryInline />
        </div>
      )}

      {overdue.length > 0 && (
        <div>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-destructive">En retard · {overdue.length}</h2>
          <div className="space-y-1.5">{overdue.map(renderTask)}</div>
        </div>
      )}

      {mode === "week" ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {weekDays.map((day, i) => {
              const dayTasks = byDay.get(day) ?? [];
              const isToday = day === today;
              return (
                <div
                  key={day}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverDay(day);
                  }}
                  onDragLeave={() => setDragOverDay((v) => (v === day ? null : v))}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDrop(day);
                  }}
                  className={`space-y-1.5 rounded-lg border p-2 ${isToday ? "border-t-2 border-t-accent-orange border-border" : "border-border"} ${dragOverDay === day ? "ring-2 ring-accent-orange" : ""}`}
                >
                  <h3 className={`text-xs font-semibold uppercase tracking-wide ${isToday ? "text-accent-orange" : "text-muted-foreground"}`}>
                    {DAY_LABELS[i]} <span className="font-normal normal-case">{new Date(`${day}T00:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>
                  </h3>
                  <div className="space-y-1.5">
                    {dayTasks.length === 0 ? (
                      <p className="py-2 text-center text-xs text-muted-foreground">Aucune tâche</p>
                    ) : (
                      dayTasks.map(renderTask)
                    )}
                  </div>
                  {canEdit && !readOnlyLabel && <AddTaskToDay boardId={boardId} plannedDate={day} categories={categories} />}
                </div>
              );
            })}
          </div>

          {/* "Sans date" n'est plus une 8e colonne de la grille (elle forçait
              toute la semaine à s'élargir horizontalement) mais une zone
              séparée sous la grille, en largeur pleine — audit UX Ma semaine. */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverDay("none");
            }}
            onDragLeave={() => setDragOverDay((v) => (v === "none" ? null : v))}
            onDrop={(e) => {
              e.preventDefault();
              if (!dragTaskId || !canEdit) return;
              const taskId = dragTaskId;
              setDragTaskId(null);
              setDragOverDay(null);
              persistTaskDate(taskId, null);
            }}
            className={`space-y-1.5 rounded-lg border border-dashed border-border p-2 ${dragOverDay === "none" ? "ring-2 ring-accent-orange" : ""}`}
          >
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sans date {noDate.length > 0 && `· ${noDate.length}`}</h3>
            {noDate.length === 0 ? (
              <p className="py-1 text-xs text-muted-foreground">Aucune tâche sans date.</p>
            ) : (
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{noDate.map(renderTask)}</div>
            )}
            {canEdit && !readOnlyLabel && (
              <div className="xl:max-w-xs">
                <AddTaskToDay boardId={boardId} plannedDate={null} categories={categories} />
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">Tâche</th>
                <th className="px-3 py-2 font-medium">Jour</th>
                <th className="px-3 py-2 font-medium">Statut</th>
                <th className="px-3 py-2 font-medium">Priorité</th>
                <th className="px-3 py-2 font-medium">Estimé</th>
                <th className="px-3 py-2 font-medium">Sous-tâches</th>
              </tr>
            </thead>
            <tbody>
              {[...weekDays.flatMap((d) => byDay.get(d) ?? []), ...noDate].map((t) => {
                const progress = computeSubtaskProgress(childrenByParent.get(t.id) ?? []);
                return (
                  <tr key={t.id} className="border-b border-border last:border-0">
                    <td className="px-3 py-2 text-foreground">{t.title}</td>
                    <td className="px-3 py-2 text-muted-foreground">{t.planned_date ? new Date(`${t.planned_date}T00:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" }) : "Sans date"}</td>
                    <td className="px-3 py-2 text-muted-foreground">{TASK_STATUS_LABELS[t.status]}</td>
                    <td className="px-3 py-2 text-muted-foreground">{TASK_PRIORITY_LABELS[t.priority]}</td>
                    <td className="px-3 py-2 text-muted-foreground">{t.estimated_minutes != null ? formatMinutes(t.estimated_minutes) : "—"}</td>
                    <td className="px-3 py-2 text-muted-foreground">{progress.total > 0 ? `${progress.done}/${progress.total}` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between pt-2">
        <span className="text-xs text-muted-foreground">Les tâches terminées se retrouvent dans l&apos;historique.</span>
        <Link href="/productivity/termine" className="text-xs text-accent-orange hover:underline">
          Voir l&apos;historique
        </Link>
      </div>

      {active.length === 0 && (
        <p className="text-sm text-muted-foreground">Aucune tâche pour l&apos;instant — ajoute-en une ci-dessus.</p>
      )}

      <SourceConfirmDialog pending={pendingSourceConfirm} onDone={() => setPendingSourceConfirm(null)} />
    </div>
  );
}
