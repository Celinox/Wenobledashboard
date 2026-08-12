"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { verifyEmailDomain } from "@/lib/email/actions";

// Force un vrai appel à l'API Resend (jamais un simple rafraîchissement
// d'interface) — utilisé aussi bien pour la vérification manuelle.
export function VerifyDnsButton({ domainId }: { domainId: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function verify() {
    const fd = new FormData();
    fd.set("domainId", domainId);
    startTransition(async () => {
      const result = await verifyEmailDomain(fd);
      if (result?.error) {
        toast.error(result.error);
        router.refresh();
        return;
      }
      if (result?.status === "verified") toast.success("Domaine vérifié.");
      else toast.warning("Configuration DNS incomplète — vérifie les enregistrements ci-dessous.");
      router.refresh();
    });
  }

  return (
    <Button variant="outline" size="sm" onClick={verify} disabled={isPending}>
      {isPending ? "Vérification…" : "Vérifier la configuration DNS"}
    </Button>
  );
}
