"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PortalConfig, PortalTone } from "@/lib/portal/types";
import { PORTAL_TONE_LABELS } from "@/lib/portal/types";
import { updatePortalAppearance } from "@/lib/portal/actions";

export function PortalAppearancePanel({ projectId, config }: { projectId: string; config: PortalConfig | null }) {
  const [tone, setTone] = useState<PortalTone>(config?.tone ?? "professional");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    formData.set("projectId", projectId);
    formData.set("tone", tone);
    startTransition(async () => {
      const result = await updatePortalAppearance(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Apparence enregistrée.");
        router.refresh();
      }
    });
  }

  return (
    <form action={handleSubmit} className="max-w-lg space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="portal-title">Titre affiché au client</Label>
        <Input id="portal-title" name="title" placeholder="Ex. Refonte du site Dupont" defaultValue={config?.title ?? ""} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="portal-welcome">Message d&apos;accueil</Label>
        <Textarea
          id="portal-welcome"
          name="welcomeMessage"
          rows={3}
          placeholder="Bienvenue dans votre espace projet…"
          defaultValue={config?.welcome_message ?? ""}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="portal-tone">Ton du projet</Label>
        <Select value={tone} onValueChange={(v) => v && setTone(v as PortalTone)}>
          <SelectTrigger id="portal-tone" className="w-full">
            <SelectValue placeholder="Professionnel">{(v: string | null) => PORTAL_TONE_LABELS[(v as PortalTone) ?? "professional"]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(PORTAL_TONE_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Le ton n&apos;affecte que la présentation, jamais les données métier.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="portal-accent">Couleur d&apos;accent (facultatif)</Label>
        <Input id="portal-accent" name="accentColor" type="text" placeholder="#FF8800" defaultValue={config?.accent_color ?? ""} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="portal-cover">Image de couverture — URL (facultatif)</Label>
        <Input id="portal-cover" name="coverImageUrl" type="url" placeholder="https://…" defaultValue={config?.cover_image_url ?? ""} />
      </div>
      <Button type="submit" disabled={isPending}>
        Enregistrer
      </Button>
    </form>
  );
}
