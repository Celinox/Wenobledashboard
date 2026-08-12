import { requireEmailManager } from "@/lib/email/permissions";
import { getEmailTemplatesForWorkspace } from "@/lib/email/template-actions";
import { TemplatesView } from "./_components/templates-view";

export default async function EmailTemplatesPage() {
  await requireEmailManager();
  const templates = await getEmailTemplatesForWorkspace();

  return (
    <div className="space-y-4 p-8">
      <div>
        <h1 className="font-heading text-lg font-semibold">Modèles d&apos;e-mails</h1>
        <p className="text-sm text-muted-foreground">
          Variables disponibles : <code>{"{{prenom}}"}</code>, <code>{"{{nom}}"}</code>,{" "}
          <code>{"{{entreprise}}"}</code>, <code>{"{{affaire}}"}</code>, <code>{"{{montant}}"}</code>,{" "}
          <code>{"{{responsable}}"}</code>, <code>{"{{pipeline}}"}</code>, <code>{"{{etape}}"}</code>.
        </p>
      </div>

      <TemplatesView templates={templates} />
    </div>
  );
}
