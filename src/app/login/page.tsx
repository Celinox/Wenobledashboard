import { login } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <form className="w-full max-w-sm space-y-4">
        <h1 className="font-heading text-2xl font-bold text-foreground">Connexion</h1>

        {error && (
          <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground">
            {error}
          </p>
        )}

        <div className="space-y-1">
          <label htmlFor="email" className="text-sm font-medium text-foreground">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            className="w-full rounded border border-input bg-background px-3 py-2 text-foreground"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="password" className="text-sm font-medium text-foreground">
            Mot de passe
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            className="w-full rounded border border-input bg-background px-3 py-2 text-foreground"
          />
        </div>

        <button
          formAction={login}
          className="w-full rounded bg-primary px-3 py-2 text-primary-foreground"
        >
          Se connecter
        </button>

        <a href="/mot-de-passe-oublie" className="block text-center text-xs text-muted-foreground hover:underline">
          Mot de passe oublié ?
        </a>
      </form>
    </div>
  );
}
