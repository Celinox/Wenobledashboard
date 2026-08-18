// Traduction UI des codes techniques (§56/57 du brief) — le code
// `module.entity.action` reste la seule source de vérité stockée en base,
// jamais une phrase française. Ajouter une entrée ici à chaque nouvelle
// action instrumentée ; le fallback en dessous reste lisible en attendant.

export const MODULE_LABELS: Record<string, string> = {
  crm: "CRM",
  sales: "Ventes",
  finance: "Finance",
  admin: "ADMIN",
  support: "Support",
  projects: "Projets",
  productivity: "Productivity",
  calendar: "Calendrier",
  auth: "Authentification",
  workspace: "Workspace",
  connections: "Connexions",
};

export const ACTION_LABELS: Record<string, string> = {
  "crm.deal.stage_changed": "a déplacé une affaire",
  "crm.deal.won": "a marqué une affaire comme gagnée",
  "crm.deal.lost": "a marqué une affaire comme perdue",
  "crm.deal.reopened": "a rouvert une affaire",
  "crm.deal.transferred_to_sales": "a transféré une affaire vers Vente",
  "finance.transaction.classification_changed": "a modifié la classification d'une transaction",
  "admin.user.role_changed": "a changé le rôle d'un membre",
};

/** Libellé humain d'une action — traduction connue si elle existe, sinon dérivée du code technique (jamais le code brut affiché tel quel, §56). */
export function actionLabel(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const parts = action.split(".");
  const verb = parts[parts.length - 1] ?? action;
  const humanized = verb.replace(/_/g, " ");
  return humanized.charAt(0).toUpperCase() + humanized.slice(1);
}

export function moduleLabel(module: string): string {
  return MODULE_LABELS[module] ?? module;
}

const FIELD_LABELS: Record<string, string> = {
  stage: "Étape",
  category: "Catégorie",
  charge_type: "Type de charge",
  role: "Rôle",
  owner_id: "Responsable",
  amount: "Montant",
  source: "Source",
};

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}
