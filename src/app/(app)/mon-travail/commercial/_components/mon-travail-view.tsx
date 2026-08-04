"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/crm/empty-state";
import { ActivityFeed } from "@/components/crm/activity-feed";
import { TaskForm } from "@/components/crm/task-form";
import { createTask, completeTask, rescheduleTask } from "@/lib/crm/server-actions/tasks";
import type { ProfileRow, DealWithRelations } from "@/lib/crm/queries";
import type { Task, Activity } from "@/lib/crm/types";
import { CheckCircle2, Briefcase, ListTodo } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

function today() {
  return new Date().toISOString().slice(0, 10);
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(date));
}

function formatAmount(amount: number | null, currency: string) {
  if (amount == null) return "—";
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function TaskLine({ task, showReschedule }: { task: Task; showReschedule?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  function complete() {
    setPending(true);
    const fd = new FormData();
    fd.set("id", task.id);
    completeTask(fd).then(() => {
      toast.success("Tâche terminée");
      router.refresh();
    });
  }

  function reschedule(dueDate: string) {
    const fd = new FormData();
    fd.set("id", task.id);
    fd.set("dueDate", dueDate);
    rescheduleTask(fd).then(() => {
      toast.success("Tâche reportée");
      router.refresh();
    });
  }

  const linkedLabel = task.deal?.name || (task.prospect ? `${task.prospect.first_name} ${task.prospect.last_name}` : null);

  return (
    <div className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
      <input type="checkbox" disabled={pending} onChange={complete} className="size-4 accent-accent-orange" />
      <div className="flex-1">
        <p>{task.title}</p>
        {linkedLabel && <p className="text-xs text-muted-foreground">{linkedLabel}</p>}
      </div>
      {task.due_date && (
        <span className="text-xs text-muted-foreground">{formatDate(task.due_date)}</span>
      )}
      {showReschedule && (
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" className="h-6 px-1.5 text-xs" onClick={() => reschedule(today())}>
            Aujourd&apos;hui
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-1.5 text-xs"
            onClick={() => {
              const d = new Date();
              d.setDate(d.getDate() + 1);
              reschedule(d.toISOString().slice(0, 10));
            }}
          >
            Demain
          </Button>
        </div>
      )}
    </div>
  );
}

export function MonTravailView({
  tasks,
  openDeals,
  dealsNeedingAction,
  recentActivity,
  profiles,
  currentProfileId,
}: {
  tasks: Task[];
  openDeals: DealWithRelations[];
  dealsNeedingAction: { deal: DealWithRelations; reason: string }[];
  recentActivity: Activity[];
  profiles: ProfileRow[];
  currentProfileId: string;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const todayStr = today();

  const overdue = tasks.filter(
    (t) => t.status !== "done" && t.due_date && t.due_date < todayStr
  );
  const dueToday = tasks.filter((t) => t.status !== "done" && t.due_date === todayStr);
  const upcoming = tasks
    .filter((t) => t.status !== "done" && t.due_date && t.due_date > todayStr)
    .slice(0, 8);

  const totalOpenAmount = openDeals.reduce((sum, d) => sum + (d.amount ?? 0), 0);

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold">Mon travail commercial</h1>
          <p className="text-sm text-muted-foreground">
            {dueToday.length} tâche{dueToday.length !== 1 ? "s" : ""} aujourd&apos;hui ·{" "}
            {overdue.length} en retard · {dealsNeedingAction.length} affaire
            {dealsNeedingAction.length !== 1 ? "s" : ""} à surveiller
          </p>
        </div>
        <div className="flex gap-2">
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger
              render={
                <Button size="sm">
                  <Plus className="size-4" />
                  Nouvelle tâche
                </Button>
              }
            />
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Nouvelle tâche</DialogTitle>
              </DialogHeader>
              <TaskForm
                action={createTask}
                profiles={profiles}
                defaultValues={{ assigneeId: currentProfileId }}
                submitLabel="Créer"
                onSuccess={() => setCreateOpen(false)}
              />
            </DialogContent>
          </Dialog>
          <Link href="/crm/affaires">
            <Button size="sm" variant="outline">
              Nouvelle affaire
            </Button>
          </Link>
          <Link href="/crm/prospects">
            <Button size="sm" variant="outline">
              Nouveau prospect
            </Button>
          </Link>
        </div>
      </div>

      {/* Résumé du jour */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border p-3">
          <p className="text-2xl font-bold">{dueToday.length}</p>
          <p className="text-xs text-muted-foreground">Tâches aujourd&apos;hui</p>
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="text-2xl font-bold text-destructive">{overdue.length}</p>
          <p className="text-xs text-muted-foreground">Tâches en retard</p>
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="text-2xl font-bold">{dealsNeedingAction.length}</p>
          <p className="text-xs text-muted-foreground">Affaires à surveiller</p>
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="text-2xl font-bold">{formatAmount(totalOpenAmount, "EUR")}</p>
          <p className="text-xs text-muted-foreground">Montant ouvert</p>
        </div>
      </div>

      {/* Tâches en retard */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Tâches en retard</h2>
        {overdue.length === 0 ? (
          <p className="text-sm text-muted-foreground">Tout est à jour.</p>
        ) : (
          <div className="space-y-1.5">
            {overdue.map((t) => (
              <TaskLine key={t.id} task={t} showReschedule />
            ))}
          </div>
        )}
      </section>

      {/* Tâches du jour */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Tâches du jour</h2>
        {dueToday.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="Aucune tâche prévue aujourd'hui"
            description="Profite de ce temps pour avancer sur tes affaires prioritaires."
          />
        ) : (
          <div className="space-y-1.5">
            {dueToday.map((t) => (
              <TaskLine key={t.id} task={t} />
            ))}
          </div>
        )}
      </section>

      {/* Tâches à venir */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Tâches à venir</h2>
        {upcoming.length === 0 ? (
          <p className="text-sm text-muted-foreground">Rien de planifié pour l&apos;instant.</p>
        ) : (
          <div className="space-y-1.5">
            {upcoming.map((t) => (
              <TaskLine key={t.id} task={t} />
            ))}
          </div>
        )}
      </section>

      {/* Affaires nécessitant une action */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Affaires nécessitant une action</h2>
        {dealsNeedingAction.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune affaire ne nécessite d&apos;action particulière.</p>
        ) : (
          <div className="space-y-1.5">
            {dealsNeedingAction.map(({ deal, reason }) => (
              <div key={deal.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">{deal.name}</p>
                  <p className="text-xs text-muted-foreground">{reason}</p>
                </div>
                <Badge variant="secondary">{formatAmount(deal.amount, deal.currency)}</Badge>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Mes affaires ouvertes */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Mes affaires ouvertes</h2>
        {openDeals.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title="Aucune affaire ne t'est attribuée pour le moment"
            description="Les affaires dont tu es responsable apparaîtront ici."
          />
        ) : (
          <div className="space-y-1.5">
            {openDeals.map((deal) => (
              <div key={deal.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">{deal.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {deal.prospect ? `${deal.prospect.first_name} ${deal.prospect.last_name}` : "—"}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {deal.estimated_close_date && <span>Clôture {formatDate(deal.estimated_close_date)}</span>}
                  <Badge variant="secondary">{formatAmount(deal.amount, deal.currency)}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Activité récente */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Activité récente</h2>
        {recentActivity.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ListTodo className="size-4" />
            Rien à signaler récemment.
          </div>
        ) : (
          <ActivityFeed activities={recentActivity} />
        )}
      </section>
    </div>
  );
}
