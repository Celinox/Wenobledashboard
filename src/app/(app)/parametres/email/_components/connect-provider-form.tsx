"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { connectEmailProvider } from "@/lib/email/actions";

// Clé API saisie directement dans l'interface produit, chiffrée côté
// serveur avant stockage (src/lib/integrations/secrets.ts) — jamais
// transmise ailleurs.
export function ConnectProviderForm() {
  const [secret, setSecret] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function submit() {
    if (!secret.trim()) return;
    const fd = new FormData();
    fd.set("secret", secret.trim());
    startTransition(async () => {
      const result = await connectEmailProvider(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Resend connecté.");
      setSecret("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Connecter votre domaine</h2>
        <p className="text-xs text-muted-foreground">
          Configurez votre domaine pour envoyer et recevoir des e-mails depuis Wenoble. Renseigne d&apos;abord une
          clé API Resend.
        </p>
      </div>
      <div className="flex gap-2">
        <Input
          type="password"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          placeholder="Clé API Resend (re_...)"
          className="max-w-sm"
        />
        <Button onClick={submit} disabled={isPending || !secret.trim()}>
          {isPending ? "Connexion…" : "Connecter"}
        </Button>
      </div>
    </div>
  );
}
