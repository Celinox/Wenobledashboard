"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ReinitialiserMotDePassePage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    // Le lien de récupération Supabase établit une session temporaire côté
    // client via l'événement PASSWORD_RECOVERY — on n'accepte de proposer le
    // formulaire qu'une fois cette session confirmée.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setReady(true);
    });
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) setReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 10) {
      setError("Le mot de passe doit contenir au moins 10 caractères.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }

    setPending(true);
    const supabase = createClient();
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setPending(false);
    setPassword("");
    setConfirmPassword("");

    if (updateError) {
      setError("Impossible de définir le mot de passe. Le lien a peut-être expiré.");
      return;
    }
    setSuccess(true);
    setTimeout(() => router.push("/login"), 2000);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-4">
        <h1 className="font-heading text-2xl font-bold text-foreground">Nouveau mot de passe</h1>

        {!ready && !success && (
          <p className="text-sm text-muted-foreground">Vérification du lien de réinitialisation…</p>
        )}

        {success && (
          <p className="rounded-md border border-success/40 bg-success/10 px-3 py-2 text-sm text-foreground">
            Mot de passe défini avec succès. Redirection vers la connexion…
          </p>
        )}

        {ready && !success && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground">
                {error}
              </p>
            )}
            <div className="space-y-1">
              <label htmlFor="password" className="text-sm font-medium text-foreground">
                Nouveau mot de passe
              </label>
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded border border-input bg-background px-3 py-2 text-foreground"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="confirmPassword" className="text-sm font-medium text-foreground">
                Confirmer le nouveau mot de passe
              </label>
              <input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded border border-input bg-background px-3 py-2 text-foreground"
              />
            </div>
            <button
              type="submit"
              disabled={pending}
              className="w-full rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-60"
            >
              Définir le nouveau mot de passe
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
