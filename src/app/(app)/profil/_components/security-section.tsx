"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestEmailChange, changePassword } from "@/lib/profile/actions";

export function SecuritySection({ currentEmail }: { currentEmail: string | null }) {
  return (
    <div className="space-y-10">
      <EmailChangeForm currentEmail={currentEmail} />
      <div className="border-t border-border" />
      <PasswordChangeForm />
    </div>
  );
}

function EmailChangeForm({ currentEmail }: { currentEmail: string | null }) {
  const [newEmail, setNewEmail] = useState("");
  const [pending, startTransition] = useTransition();
  const [pendingConfirmation, setPendingConfirmation] = useState(false);

  function handleSubmit() {
    const formData = new FormData();
    formData.set("newEmail", newEmail);
    startTransition(async () => {
      const result = await requestEmailChange(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setPendingConfirmation(true);
      setNewEmail("");
      toast.success(result?.message ?? "E-mail de confirmation envoyé.");
    });
  }

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-medium text-foreground">Adresse e-mail</h2>
      <p className="text-sm text-muted-foreground">
        Adresse actuelle : <span className="text-foreground">{currentEmail ?? "—"}</span>
      </p>

      {pendingConfirmation && (
        <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
          Une confirmation est en attente sur la nouvelle adresse. Ton adresse de connexion reste{" "}
          <span className="font-medium">{currentEmail}</span> jusqu&apos;à validation du lien reçu par e-mail.
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="newEmail">Nouvelle adresse e-mail</Label>
        <Input
          id="newEmail"
          type="email"
          autoComplete="email"
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          placeholder="nouvelle.adresse@exemple.com"
        />
      </div>
      <Button type="button" onClick={handleSubmit} disabled={pending || !newEmail.trim()}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        Modifier mon adresse e-mail
      </Button>
    </section>
  );
}

function PasswordChangeForm() {
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [pending, startTransition] = useTransition();

  function clearFields() {
    setOldPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  function handleSubmit() {
    const formData = new FormData();
    formData.set("oldPassword", oldPassword);
    formData.set("newPassword", newPassword);
    formData.set("confirmPassword", confirmPassword);
    startTransition(async () => {
      const result = await changePassword(formData);
      // Les champs sont toujours vidés après une erreur critique ou un
      // succès — jamais de valeur de mot de passe conservée en mémoire.
      clearFields();
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Ton mot de passe a été modifié avec succès.");
    });
  }

  const inputType = showPasswords ? "text" : "password";

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-foreground">Mot de passe</h2>
        <button
          type="button"
          onClick={() => setShowPasswords((v) => !v)}
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {showPasswords ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          {showPasswords ? "Masquer" : "Afficher"}
        </button>
      </div>

      <div className="space-y-2">
        <Label htmlFor="oldPassword">Ancien mot de passe</Label>
        <Input
          id="oldPassword"
          type={inputType}
          autoComplete="current-password"
          value={oldPassword}
          onChange={(e) => setOldPassword(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="newPassword">Nouveau mot de passe</Label>
        <Input
          id="newPassword"
          type={inputType}
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">Au moins 10 caractères.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Confirmer le nouveau mot de passe</Label>
        <Input
          id="confirmPassword"
          type={inputType}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
      </div>

      <Button
        type="button"
        onClick={handleSubmit}
        disabled={pending || !oldPassword || !newPassword || !confirmPassword}
      >
        {pending && <Loader2 className="size-4 animate-spin" />}
        Modifier mon mot de passe
      </Button>

      <a
        href="/mot-de-passe-oublie"
        target="_blank"
        rel="noreferrer"
        className="block text-xs text-muted-foreground underline-offset-2 hover:underline"
      >
        Mot de passe oublié ?
      </a>
    </section>
  );
}
