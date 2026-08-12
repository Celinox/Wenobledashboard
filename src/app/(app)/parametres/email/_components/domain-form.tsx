"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addEmailDomain } from "@/lib/email/actions";

export function DomainForm() {
  const [domain, setDomain] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function submit() {
    const trimmed = domain.trim();
    if (!trimmed) return;
    const fd = new FormData();
    fd.set("domain", trimmed);
    startTransition(async () => {
      const result = await addEmailDomain(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Domaine ajouté — publie les enregistrements DNS puis vérifie.");
      setDomain("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-2 rounded-lg border border-border p-4">
      <p className="text-sm font-semibold text-foreground">Domaine</p>
      <div className="flex gap-2">
        <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="entreprise.com" className="max-w-sm" />
        <Button onClick={submit} disabled={isPending || !domain.trim()}>
          {isPending ? "Ajout…" : "Vérifier le domaine"}
        </Button>
      </div>
    </div>
  );
}
