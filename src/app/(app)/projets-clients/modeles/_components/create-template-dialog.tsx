"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createClientProjectTemplate } from "@/lib/client-projects/actions";

export function CreateTemplateDialog() {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await createClientProjectTemplate(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Modèle créé.");
      router.refresh();
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button>
            <Plus className="size-4" />
            Créer un modèle
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Créer un modèle</DialogTitle>
        </DialogHeader>
        <form action={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="tpl-name">Nom</Label>
            <Input id="tpl-name" name="name" placeholder="Ex. Site Webflow standard" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tpl-description">Description (facultatif)</Label>
            <Textarea id="tpl-description" name="description" rows={2} />
          </div>
          <p className="text-xs text-muted-foreground">
            Pour cette première version, un modèle ne contient qu&apos;un nom et une description. Les sections, tâches et
            jalons pré-remplis arriveront dans une prochaine phase.
          </p>
          <Button type="submit" disabled={isPending} className="w-full">
            Créer le modèle
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
