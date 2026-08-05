import { signOut } from "@/components/shell/actions";

// Atteinte par un utilisateur authentifié (compte Supabase valide) mais sans
// aucune ligne workspace_members active — ex. un compte créé directement dans
// le dashboard Supabase, jamais rattaché via Paramètres > Membres > Inviter.
// Ne PAS rediriger vers /login ici : un utilisateur authentifié y serait
// immédiatement renvoyé par le middleware, créant une boucle infinie.
export default function NoWorkspacePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-4 text-center">
        <h1 className="font-heading text-xl font-bold text-foreground">Aucun espace de travail</h1>
        <p className="text-sm text-muted-foreground">
          Ton compte existe mais n&apos;est rattaché à aucun espace de travail. Demande à un administrateur de
          t&apos;ajouter depuis <span className="font-medium text-foreground">Paramètres &gt; Membres</span>.
        </p>
        <form action={signOut}>
          <button
            type="submit"
            className="w-full rounded bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
          >
            Se déconnecter
          </button>
        </form>
      </div>
    </div>
  );
}
