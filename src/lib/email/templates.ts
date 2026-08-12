export type EmailTemplate = {
  id: string;
  workspace_id: string;
  name: string;
  subject: string;
  body: string;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

export type TemplateVariableContext = {
  prenom?: string | null;
  nom?: string | null;
  entreprise?: string | null;
  affaire?: string | null;
  montant?: string | null;
  responsable?: string | null;
  pipeline?: string | null;
  etape?: string | null;
};

const VARIABLE_PATTERN = /\{\{\s*(\w+)\s*\}\}/g;

// Ne remplace que les variables réellement supportées — n'importe quel
// autre `{{...}}` (faute de frappe, variable non prévue) reste tel quel ET
// est remonté comme "manquant", pour ne jamais laisser passer un e-mail
// avec un placeholder non résolu (§22 : bloquant tant que non résolu).
export function resolveTemplateVariables(
  template: { subject: string; body: string },
  context: TemplateVariableContext
): { subject: string; body: string; missingVariables: string[] } {
  const missing = new Set<string>();

  function replace(text: string): string {
    return text.replace(VARIABLE_PATTERN, (match, key: string) => {
      const value = (context as Record<string, string | null | undefined>)[key];
      if (value === undefined) {
        missing.add(key);
        return match;
      }
      if (value === null || value.trim() === "") {
        missing.add(key);
        return match;
      }
      return value;
    });
  }

  const subject = replace(template.subject);
  const body = replace(template.body);

  return { subject, body, missingVariables: Array.from(missing) };
}
