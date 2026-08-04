"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { acceptPortalInvite } from "@/lib/portal/portal-actions";

export function AcceptInviteForm({ token, email }: { token: string; email: string }) {
  const [isPending, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    formData.set("token", token);
    startTransition(async () => {
      const result = await acceptPortalInvite(formData);
      if (result?.error) toast.error(result.error);
    });
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label>E-mail</Label>
        <Input value={email} disabled />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="firstName">Prénom</Label>
          <Input id="firstName" name="firstName" required autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="lastName">Nom</Label>
          <Input id="lastName" name="lastName" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Mot de passe (8 caractères minimum)</Label>
        <Input id="password" name="password" type="password" minLength={8} required />
      </div>
      <Button type="submit" className="w-full" disabled={isPending}>
        Créer mon accès
      </Button>
    </form>
  );
}
