export type ClientProjectStatus =
  | "draft"
  | "to_start"
  | "in_progress"
  | "waiting_client"
  | "at_risk"
  | "blocked"
  | "in_validation"
  | "done"
  | "abandoned"
  | "archived";

export type Priority = "low" | "normal" | "high" | "critical";

export type ClientTaskStatus = "todo" | "in_progress" | "in_review" | "waiting_client" | "blocked" | "done" | "cancelled";

export type Visibility = "standard" | "confidential";
export type ClientProjectMemberRole = "contributor" | "observer" | "validator";
export type DocumentType =
  | "brief"
  | "commercial_proposal"
  | "quote"
  | "contract"
  | "specifications"
  | "presentation"
  | "mockup"
  | "strategic_doc"
  | "meeting_notes"
  | "client_file"
  | "deliverable"
  | "other";
export type DocumentStatus = "draft" | "to_validate" | "validated" | "obsolete" | "archived";

export const CLIENT_PROJECT_STATUS_LABELS: Record<ClientProjectStatus, string> = {
  draft: "Brouillon",
  to_start: "À démarrer",
  in_progress: "En cours",
  waiting_client: "En attente client",
  at_risk: "À risque",
  blocked: "Bloqué",
  in_validation: "En validation",
  done: "Terminé",
  abandoned: "Abandonné",
  archived: "Archivé",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: "Basse",
  normal: "Normale",
  high: "Haute",
  critical: "Critique",
};

export const CLIENT_TASK_STATUS_LABELS: Record<ClientTaskStatus, string> = {
  todo: "À faire",
  in_progress: "En cours",
  in_review: "En revue",
  waiting_client: "En attente client",
  blocked: "Bloquée",
  done: "Terminée",
  cancelled: "Annulée",
};

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  brief: "Brief",
  commercial_proposal: "Proposition commerciale",
  quote: "Devis",
  contract: "Contrat",
  specifications: "Cahier des charges",
  presentation: "Présentation",
  mockup: "Maquette",
  strategic_doc: "Document stratégique",
  meeting_notes: "Compte rendu",
  client_file: "Fichier client",
  deliverable: "Livrable",
  other: "Autre",
};

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  draft: "Brouillon",
  to_validate: "À valider",
  validated: "Validé",
  obsolete: "Obsolète",
  archived: "Archivé",
};

export const ACTIVE_CLIENT_PROJECT_STATUSES: ClientProjectStatus[] = [
  "to_start",
  "in_progress",
  "waiting_client",
  "at_risk",
  "blocked",
  "in_validation",
];

export type ProfileRef = {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
};

export type ProspectRef = {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
};

export type ClientProject = {
  id: string;
  workspace_id: string;
  client_id: string;
  deal_id: string | null;
  proposal_id: string | null;
  quote_id: string | null;
  subscription_id: string | null;
  template_id: string | null;
  name: string;
  description: string | null;
  objective: string | null;
  expected_outcome: string | null;
  status: ClientProjectStatus;
  priority: Priority;
  project_owner_user_id: string;
  client_contact_id: string | null;
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
  visibility: Visibility;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  owner: ProfileRef | null;
  client: ProspectRef | null;
};

export type ClientProjectSection = {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  position: number;
  due_date: string | null;
  created_at: string;
  updated_at: string;
};

export type ClientProjectTask = {
  id: string;
  workspace_id: string;
  project_id: string;
  section_id: string | null;
  parent_task_id: string | null;
  title: string;
  description: string | null;
  validation_criteria: string | null;
  depth: 0 | 1 | 2;
  status: ClientTaskStatus;
  priority: Priority;
  assignee_user_id: string | null;
  created_by: string;
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
  position: number;
  weight: "low" | "normal" | "high";
  created_at: string;
  updated_at: string;
  dependency_blocked: boolean;
  needs_dependency_review: boolean;
  force_started_at: string | null;
  force_started_by: string | null;
  force_start_reason: string | null;
  assignee: ProfileRef | null;
  project: { id: string; name: string } | null;
};

export type ClientProjectDocument = {
  id: string;
  project_id: string;
  task_id: string | null;
  document_type: DocumentType;
  name: string;
  description: string | null;
  file_reference: string | null;
  external_url: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  source_type: "link" | "upload";
  status: DocumentStatus;
  is_pinned: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  author: ProfileRef | null;
};

// --- Phase 2 : jalons, dépendances, blocages, commentaires de tâche ---

export type MilestoneStatus = "upcoming" | "in_progress" | "reached" | "late" | "abandoned";
export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  upcoming: "À venir",
  in_progress: "En cours",
  reached: "Atteint",
  late: "En retard",
  abandoned: "Abandonné",
};

export type ClientProjectMilestone = {
  id: string;
  project_id: string;
  section_id: string | null;
  name: string;
  description: string | null;
  owner_user_id: string | null;
  status: MilestoneStatus;
  due_date: string | null;
  completed_at: string | null;
  validation_comment: string | null;
  position: number;
  created_at: string;
  updated_at: string;
  owner: ProfileRef | null;
  taskIds: string[];
};

export function isMilestoneLate(dueDate: string | null, status: MilestoneStatus): boolean {
  if (!dueDate) return false;
  if (status === "reached" || status === "abandoned") return false;
  return new Date(dueDate) < new Date(new Date().toDateString());
}

export type DependencyType = "blocks" | "blocked_by";

export type DependencyCancelledDecision = "removed" | "accepted" | "kept_blocked";
export const DEPENDENCY_CANCELLED_DECISION_LABELS: Record<DependencyCancelledDecision, string> = {
  removed: "Dépendance retirée",
  accepted: "Considérée exceptionnellement comme satisfaite",
  kept_blocked: "Tâche maintenue bloquée",
};

export type ClientProjectTaskDependency = {
  id: string;
  task_id: string;
  depends_on_task_id: string;
  dependency_type: DependencyType;
  cancelled_decision: DependencyCancelledDecision | null;
  created_at: string;
};

// Une dépendance est satisfaite uniquement si la tâche bloquante est
// "Terminée" — sauf décision explicite ("accepted") en cas d'annulation.
export function isDependencySatisfied(blockerStatus: ClientTaskStatus, cancelledDecision: DependencyCancelledDecision | null) {
  if (blockerStatus === "done") return true;
  if (blockerStatus === "cancelled") return cancelledDecision === "accepted";
  return false;
}

export type BlockerType =
  | "waiting_client"
  | "validation"
  | "missing_access"
  | "missing_information"
  | "technical_issue"
  | "dependency"
  | "resource_unavailable"
  | "internal_decision"
  | "other";
export const BLOCKER_TYPE_LABELS: Record<BlockerType, string> = {
  waiting_client: "Attente client",
  validation: "Validation",
  missing_access: "Accès manquant",
  missing_information: "Information manquante",
  technical_issue: "Problème technique",
  dependency: "Dépendance",
  resource_unavailable: "Ressource indisponible",
  internal_decision: "Décision interne",
  other: "Autre",
};

export type BlockerSeverity = "low" | "medium" | "high" | "critical";
export const BLOCKER_SEVERITY_LABELS: Record<BlockerSeverity, string> = {
  low: "Faible",
  medium: "Moyenne",
  high: "Élevée",
  critical: "Critique",
};

export type BlockerStatus = "open" | "in_progress" | "on_hold" | "resolved" | "accepted" | "abandoned";
export const BLOCKER_STATUS_LABELS: Record<BlockerStatus, string> = {
  open: "Ouvert",
  in_progress: "En cours de résolution",
  on_hold: "En attente",
  resolved: "Résolu",
  accepted: "Accepté",
  abandoned: "Abandonné",
};
export const OPEN_BLOCKER_STATUSES: BlockerStatus[] = ["open", "in_progress", "on_hold"];

export type ClientProjectBlocker = {
  id: string;
  project_id: string;
  task_id: string | null;
  title: string;
  description: string | null;
  blocker_type: BlockerType;
  severity: BlockerSeverity;
  status: BlockerStatus;
  owner_user_id: string | null;
  resolver_user_id: string | null;
  impact: string | null;
  next_action: string | null;
  detected_at: string;
  target_resolution_date: string | null;
  resolved_at: string | null;
  resolution: string | null;
  created_at: string;
  updated_at: string;
  owner: ProfileRef | null;
  resolver: ProfileRef | null;
  task: { id: string; title: string } | null;
};

export type ClientProjectTaskComment = {
  id: string;
  task_id: string;
  project_id: string;
  user_id: string;
  parent_comment_id: string | null;
  content: string;
  mentioned_user_ids: string[];
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  author: ProfileRef | null;
};

export type ClientProjectProgress = {
  percent: number;
  totalActive: number;
  done: number;
  remaining: number;
  blocked: number;
  overdue: number;
};

export function daysUntil(dueDate: string | null): number | null {
  if (!dueDate) return null;
  return Math.ceil((new Date(dueDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

export function isTaskOverdue(dueDate: string | null, status: ClientTaskStatus): boolean {
  if (!dueDate) return false;
  if (status === "done" || status === "cancelled") return false;
  return new Date(dueDate) < new Date(new Date().toDateString());
}

export function isProjectOverdue(dueDate: string | null, status: ClientProjectStatus): boolean {
  if (!dueDate) return false;
  if (status === "done" || status === "abandoned" || status === "archived") return false;
  return new Date(dueDate) < new Date(new Date().toDateString());
}

export function computeClientProjectProgress(tasks: ClientProjectTask[]): ClientProjectProgress {
  const active = tasks.filter((t) => t.status !== "cancelled");
  const done = active.filter((t) => t.status === "done").length;
  const blocked = active.filter((t) => t.status === "blocked" || t.dependency_blocked).length;
  const overdue = active.filter((t) => isTaskOverdue(t.due_date, t.status)).length;
  const totalActive = active.length;
  const percent = totalActive > 0 ? Math.round((done / totalActive) * 100) : 0;
  return { percent, totalActive, done, remaining: totalActive - done, blocked, overdue };
}

// --- Phase 3 : participants de tâche, champs personnalisés ---

export type TaskMemberRole = "contributor" | "consulted" | "observer" | "validator";
export const TASK_MEMBER_ROLE_LABELS: Record<TaskMemberRole, string> = {
  contributor: "Contributeur",
  consulted: "Consulté",
  observer: "Observateur",
  validator: "Valideur",
};

export type ClientProjectTaskMember = {
  id: string;
  task_id: string;
  user_id: string;
  role: TaskMemberRole;
  created_at: string;
  user: ProfileRef | null;
};

export type CustomFieldType =
  | "text"
  | "long_text"
  | "number"
  | "amount"
  | "percent"
  | "date"
  | "checkbox"
  | "select"
  | "user";
export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "Texte court",
  long_text: "Texte long",
  number: "Nombre",
  amount: "Montant",
  percent: "Pourcentage",
  date: "Date",
  checkbox: "Case à cocher",
  select: "Liste de choix",
  user: "Utilisateur",
};
// Un champ n'est triable/filtrable proprement que si sa valeur est stockée
// dans une colonne typée — jamais promis pour un type qui ne le permet pas.
export const CUSTOM_FIELD_SORTABLE_TYPES: CustomFieldType[] = ["number", "amount", "percent", "date", "select", "checkbox"];

export type ClientProjectCustomField = {
  id: string;
  project_id: string | null;
  template_id: string | null;
  name: string;
  description: string | null;
  field_type: CustomFieldType;
  options: string[];
  default_value: unknown;
  is_required: boolean;
  position: number;
  show_in_list: boolean;
  show_in_detail: boolean;
  is_active: boolean;
  created_by_user_id: string;
  created_at: string;
  updated_at: string;
};

export type ClientProjectTaskCustomValue = {
  id: string;
  task_id: string;
  custom_field_id: string;
  value_text: string | null;
  value_number: number | null;
  value_date: string | null;
  value_boolean: boolean | null;
  value_json: unknown;
};

// Libellés compréhensibles pour une échéance, plutôt qu'une simple date brute
// ou une couleur seule.
export function formatHumanDeadline(dueDate: string | null, status: ClientTaskStatus): string | null {
  if (!dueDate) return null;
  const target = new Date(dueDate);
  const today = new Date(new Date().toDateString());
  const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0 && status !== "done" && status !== "cancelled") {
    return `En retard de ${Math.abs(diffDays)} jour${Math.abs(diffDays) !== 1 ? "s" : ""}`;
  }
  if (diffDays === 0) return "Aujourd'hui";
  if (diffDays === 1) return "Demain";
  if (diffDays > 1 && diffDays < 7) {
    return target.toLocaleDateString("fr-FR", { weekday: "long" });
  }
  return target.toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
}
