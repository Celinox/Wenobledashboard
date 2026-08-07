import { DatabaseSearch } from "./_components/database-search";

export default function CrmDatabasePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-8">
      <div>
        <h1 className="font-heading text-lg font-semibold text-foreground">Database</h1>
        <p className="text-sm text-muted-foreground">
          Recherche unifiée dans tout ce que Wenoble connaît sur une personne ou une entreprise —
          prospects, affaires en cours et historiques.
        </p>
      </div>
      <DatabaseSearch />
    </div>
  );
}
