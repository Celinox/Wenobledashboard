import { Ban, Circle, CircleCheckBig, Clock, Eye, Flag, Loader2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ClientProjectStatus, ClientTaskStatus, Priority, DocumentStatus, MilestoneStatus, BlockerSeverity, BlockerStatus } from "./types";
import {
  CLIENT_PROJECT_STATUS_LABELS,
  CLIENT_TASK_STATUS_LABELS,
  PRIORITY_LABELS,
  DOCUMENT_STATUS_LABELS,
  MILESTONE_STATUS_LABELS,
  BLOCKER_SEVERITY_LABELS,
  BLOCKER_STATUS_LABELS,
  isTaskOverdue,
} from "./types";

type Variant = "default" | "secondary" | "destructive" | "outline";

const PROJECT_STATUS_VARIANT: Record<ClientProjectStatus, Variant> = {
  draft: "outline",
  to_start: "secondary",
  in_progress: "default",
  waiting_client: "secondary",
  at_risk: "destructive",
  blocked: "destructive",
  in_validation: "secondary",
  done: "default",
  abandoned: "outline",
  archived: "outline",
};

// Palette sémantique unique pour les statuts de tâche — réutilisée partout
// (liste, fiche, Mon travail client) : icône + libellé + couleur, jamais la
// couleur seule (accessibilité).
const TASK_STATUS_META: Record<ClientTaskStatus, { icon: typeof Circle; className: string }> = {
  todo: { icon: Circle, className: "bg-muted text-muted-foreground" },
  in_progress: { icon: Loader2, className: "bg-info/10 text-info" },
  in_review: { icon: Eye, className: "bg-accent-purple/10 text-accent-purple" },
  waiting_client: { icon: Clock, className: "bg-accent-orange/10 text-accent-orange" },
  blocked: { icon: Ban, className: "bg-destructive/10 text-destructive" },
  done: { icon: CircleCheckBig, className: "bg-success/10 text-success" },
  cancelled: { icon: XCircle, className: "bg-muted/60 text-muted-foreground/70" },
};

const PRIORITY_VARIANT: Record<Priority, Variant> = {
  low: "outline",
  normal: "secondary",
  high: "default",
  critical: "destructive",
};

const DOCUMENT_STATUS_VARIANT: Record<DocumentStatus, Variant> = {
  draft: "outline",
  to_validate: "secondary",
  validated: "default",
  obsolete: "outline",
  archived: "outline",
};

export function ClientProjectStatusBadge({ status }: { status: ClientProjectStatus }) {
  return <Badge variant={PROJECT_STATUS_VARIANT[status]}>{CLIENT_PROJECT_STATUS_LABELS[status]}</Badge>;
}

export function ClientTaskStatusBadge({ status }: { status: ClientTaskStatus }) {
  const meta = TASK_STATUS_META[status];
  const Icon = meta.icon;
  return (
    <Badge variant="outline" className={cn("border-transparent gap-1", meta.className)}>
      <Icon className={cn("size-3", status === "in_progress" && "animate-spin [animation-duration:2s]")} />
      {CLIENT_TASK_STATUS_LABELS[status]}
    </Badge>
  );
}

// Hiérarchie des alertes (spec UX) : blocage critique > retard > en attente
// client > en revue > en cours > à faire > terminé. Le statut métier principal
// (ClientTaskStatusBadge) reste toujours affiché séparément des alertes.
export function TaskAlerts({
  status,
  dueDate,
  hasCriticalBlocker,
}: {
  status: ClientTaskStatus;
  dueDate: string | null;
  hasCriticalBlocker?: boolean;
}) {
  const overdue = isTaskOverdue(dueDate, status);
  if (!overdue && !hasCriticalBlocker) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {hasCriticalBlocker && (
        <Badge variant="outline" className="gap-1 border-transparent bg-destructive/10 text-destructive">
          <Ban className="size-3" />
          Blocage critique
        </Badge>
      )}
      {overdue && (
        <Badge variant="outline" className="gap-1 border-transparent bg-destructive/10 text-destructive">
          <Clock className="size-3" />
          En retard
        </Badge>
      )}
    </div>
  );
}

// Badge de blocage explicite (⛔ + libellé), utilisé sur la tâche/carte quand
// elle est bloquée — distinct du badge de statut pour ne pas fusionner les
// deux informations dans une seule pastille.
export function BlockerIndicator({ cause }: { cause?: string | null }) {
  return (
    <div className="flex items-center gap-1.5 rounded-md border border-destructive/20 bg-destructive/5 px-2 py-1 text-xs text-destructive">
      <Ban className="size-3.5 shrink-0" />
      <span className="font-medium">Bloquée</span>
      {cause && <span className="truncate text-destructive/80">· {cause}</span>}
    </div>
  );
}

// Disponibilité (distincte du statut métier) : la tâche est bloquée tant que
// toutes ses dépendances actives ne sont pas Terminées. Ne remplace jamais le
// badge de statut — s'affiche en complément.
export function DependencyBlockedIndicator({ count }: { count?: number }) {
  return (
    <div className="flex items-center gap-1.5 rounded-md border border-destructive/20 bg-destructive/5 px-2 py-1 text-xs text-destructive">
      <Ban className="size-3.5 shrink-0" />
      <span className="font-medium">
        {count && count > 0 ? `Bloquée par ${count} dépendance${count !== 1 ? "s" : ""}` : "Bloquée par une dépendance"}
      </span>
    </div>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <Badge variant={PRIORITY_VARIANT[priority]}>{PRIORITY_LABELS[priority]}</Badge>;
}

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  return <Badge variant={DOCUMENT_STATUS_VARIANT[status]}>{DOCUMENT_STATUS_LABELS[status]}</Badge>;
}

const MILESTONE_STATUS_VARIANT: Record<MilestoneStatus, Variant> = {
  upcoming: "outline",
  in_progress: "secondary",
  reached: "default",
  late: "destructive",
  abandoned: "outline",
};

// Distinction visuelle forte avec une tâche normale : icône drapeau + pastille
// dédiée, pas seulement une couleur différente.
export function MilestoneStatusBadge({ status }: { status: MilestoneStatus }) {
  return (
    <Badge variant={MILESTONE_STATUS_VARIANT[status]} className="gap-1">
      <Flag className="size-3" />
      {MILESTONE_STATUS_LABELS[status]}
    </Badge>
  );
}

const BLOCKER_SEVERITY_VARIANT: Record<BlockerSeverity, Variant> = {
  low: "outline",
  medium: "secondary",
  high: "default",
  critical: "destructive",
};

export function BlockerSeverityBadge({ severity }: { severity: BlockerSeverity }) {
  return <Badge variant={BLOCKER_SEVERITY_VARIANT[severity]}>{BLOCKER_SEVERITY_LABELS[severity]}</Badge>;
}

const BLOCKER_STATUS_VARIANT: Record<BlockerStatus, Variant> = {
  open: "destructive",
  in_progress: "secondary",
  on_hold: "secondary",
  resolved: "default",
  accepted: "outline",
  abandoned: "outline",
};

export function BlockerStatusBadge({ status }: { status: BlockerStatus }) {
  return <Badge variant={BLOCKER_STATUS_VARIANT[status]}>{BLOCKER_STATUS_LABELS[status]}</Badge>;
}
