export type IntegrationCategory =
  | "ia"
  | "crm"
  | "reunions"
  | "communication"
  | "finance"
  | "marketing"
  | "fichiers"
  | "calendrier"
  | "facturation"
  | "donnees_entreprise"
  | "developpement";

export const CATEGORY_LABELS: Record<IntegrationCategory, string> = {
  ia: "IA",
  crm: "CRM",
  reunions: "Réunions",
  communication: "Communication",
  finance: "Finance",
  marketing: "Marketing",
  fichiers: "Fichiers",
  calendrier: "Calendrier",
  facturation: "Facturation",
  donnees_entreprise: "Données d'entreprise",
  developpement: "Développement",
};

// Méthode d'authentification réelle d'un fournisseur ou d'une connexion —
// il n'existe plus de notion de "type de connexion" séparée (MCP/API/OAuth) :
// tout repose sur une API classique, distinguée uniquement par sa méthode
// d'authentification.
export type AuthType = "none" | "oauth2" | "api_key" | "bearer_token" | "basic_auth" | "custom_credentials";

export const AUTH_TYPE_LABELS: Record<AuthType, string> = {
  none: "Aucune",
  oauth2: "Connexion OAuth",
  api_key: "Clé API requise",
  bearer_token: "Bearer token",
  basic_auth: "Identifiants administrateur",
  custom_credentials: "Configuration personnalisée",
};

export type IntegrationProvider = {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  description: string;
  category: IntegrationCategory;
  auth_type: AuthType;
  base_api_url: string | null;
  supports_webhooks: boolean;
  supports_oauth: boolean;
  is_available: boolean;
  is_beta: boolean;
  documentation_url: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkspaceIntegrationStatus =
  | "not_configured"
  | "configuring"
  | "connected"
  | "syncing"
  | "connected_warning"
  | "error"
  | "auth_expired"
  | "insufficient_permissions"
  | "disabled"
  | "disconnected"
  | "deleting";

export const STATUS_LABELS: Record<WorkspaceIntegrationStatus, string> = {
  not_configured: "Non configuré",
  configuring: "Configuration en cours",
  connected: "Connecté",
  syncing: "Synchronisation en cours",
  connected_warning: "Connecté avec avertissement",
  error: "Erreur",
  auth_expired: "Authentification expirée",
  insufficient_permissions: "Permissions insuffisantes",
  disabled: "Désactivé",
  disconnected: "Déconnecté",
  deleting: "Suppression en cours",
};

export const STATUS_DESCRIPTIONS: Record<WorkspaceIntegrationStatus, string> = {
  not_configured: "Cette intégration n'a pas encore été configurée.",
  configuring: "La configuration est en cours de saisie.",
  connected: "L'authentification est valide et un test minimal a réussi.",
  syncing: "Une synchronisation est en cours.",
  connected_warning: "La connexion fonctionne, mais certaines permissions ou fonctionnalités sont indisponibles.",
  error: "La connexion ne peut plus effectuer l'action attendue.",
  auth_expired: "Le jeton ou les identifiants doivent être renouvelés.",
  insufficient_permissions: "La connexion existe, mais ne dispose pas des droits nécessaires.",
  disabled: "La connexion reste configurée, mais aucun flux ne s'exécute.",
  disconnected: "Les identifiants ou autorisations ont été révoqués.",
  deleting: "La configuration est en cours de suppression.",
};

export type WorkspaceIntegration = {
  id: string;
  workspace_id: string;
  provider_id: string;
  name: string;
  status: WorkspaceIntegrationStatus;
  auth_type: AuthType;
  is_personal: boolean;
  owner_user_id: string | null;
  credentials_reference: string | null;
  external_account_id: string | null;
  external_account_name: string | null;
  configuration: Record<string, unknown>;
  scopes: string[];
  last_connected_at: string | null;
  last_checked_at: string | null;
  last_sync_at: string | null;
  last_error_at: string | null;
  last_error_code: string | null;
  last_error_message: string | null;
  created_by_user_id: string | null;
  updated_by_user_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  provider?: IntegrationProvider | null;
  owner?: { id: string; full_name: string | null; email: string | null } | null;
  created_by?: { id: string; full_name: string | null; email: string | null } | null;
};

export type IntegrationCapability = {
  id: string;
  workspace_integration_id: string;
  capability_key: string;
  name: string;
  description: string | null;
  direction: "in" | "out" | "bidirectional";
  is_enabled: boolean;
  is_sensitive: boolean;
  required_scopes: string[];
  configuration: Record<string, unknown>;
  discovered_at: string;
};

export type IntegrationLog = {
  id: string;
  workspace_id: string;
  workspace_integration_id: string | null;
  level: "info" | "warning" | "error";
  event_type: string;
  message: string;
  metadata: Record<string, unknown>;
  created_by_user_id: string | null;
  created_at: string;
  created_by?: { id: string; full_name: string | null; email: string | null } | null;
};

export type ConnectionTestResult = {
  success: boolean;
  message: string;
  authValid?: boolean;
  apiReachable?: boolean;
  accountLabel?: string | null;
  responseTimeMs?: number;
  capabilitiesDiscovered?: { name: string; description: string | null }[];
  errorCode?: string;
  recommendedAction?: string;
};
