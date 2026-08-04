"use client";

import { useState, useTransition } from "react";
import { requestPasswordReset } from "./actions";

export default function MotDePasseOubliePage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const formData = new FormData();
    formData.set("email", email);
    startTransition(async () => {
      const result = await requestPasswordReset(formData);
      if (result?.error) setError(result.error);
      else setMessage(result?.message ?? "E-mail envoyé.");
    });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4">
        <h1 className="font-heading text-2xl font-bold text-foreground">Mot de passe oublié</h1>
        <p className="text-sm text-muted-foreground">
          Indique ton adresse e-mail, nous t&apos;enverrons un lien pour définir un nouveau mot de passe.
        </p>

        {message && (
          <p className="rounded-md border border-success/40 bg-success/10 px-3 py-2 text-sm text-foreground">
            {message}
          </p>
        )}
        {error && (
          <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground">
            {error}
          </p>
        )}

        <div className="space-y-1">
          <label htmlFor="email" className="text-sm font-medium text-foreground">
            Adresse e-mail
          </label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded border border-input bg-background px-3 py-2 text-foreground"
          />
        </div>

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-60"
        >
          Envoyer le lien de réinitialisation
        </button>

        <a href="/login" className="block text-center text-xs text-muted-foreground hover:underline">
          Retour à la connexion
        </a>
      </form>
    </div>
  );
}
