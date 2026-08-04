export type SearchEntityType =
  | "deal"
  | "prospect"
  | "client_project"
  | "client_task"
  | "client_milestone"
  | "client_document"
  | "internal_project"
  | "internal_task"
  | "meeting"
  | "subscription"
  | "payment"
  | "user";

export type SearchModule =
  | "crm"
  | "projets_clients"
  | "projets_internes"
  | "admin"
  | "parametres";

export const SEARCH_ENTITY_LABELS: Record<SearchEntityType, string> = {
  deal: "Affaire",
  prospect: "Prospect",
  client_project: "Projet client",
  client_task: "Tâche client",
  client_milestone: "Jalon",
  client_document: "Document",
  internal_project: "Projet interne",
  internal_task: "Tâche interne",
  meeting: "Réunion",
  subscription: "Abonnement",
  payment: "Paiement",
  user: "Utilisateur",
};

export const SEARCH_MODULE_LABELS: Record<SearchModule, string> = {
  crm: "CRM",
  projets_clients: "Projets clients",
  projets_internes: "Projets internes",
  admin: "Admin",
  parametres: "Paramètres",
};

/** Format de résultat commun à tous les domaines — voir src/lib/search/service.ts. */
export type SearchResultItem = {
  id: string;
  workspace_id: string;
  entity_type: SearchEntityType;
  module: SearchModule;
  title: string;
  subtitle: string | null;
  snippet: string | null;
  status: string | null;
  url: string;
  updated_at: string | null;
  relevance_score: number;
  metadata: {
    responsible?: string | null;
    dueDate?: string | null;
    amount?: number | null;
    currency?: string | null;
  };
};

export type SearchFilters = {
  types?: SearchEntityType[];
  module?: SearchModule;
  client?: string;
  responsible?: string;
  status?: string;
};

export type ParsedQuery = {
  freeText: string;
  filters: SearchFilters;
};
