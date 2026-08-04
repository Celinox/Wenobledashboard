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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CUSTOM_FIELD_TYPE_LABELS, type CustomFieldType } from "@/lib/client-projects/types";
import { createCustomField } from "@/lib/client-projects/actions";

export function CreateCustomFieldDialog({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [fieldType, setFieldType] = useState<CustomFieldType>("text");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    formData.set("projectId", projectId);
    formData.set("fieldType", fieldType);
    startTransition(async () => {
      const result = await createCustomField(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Champ personnalisé créé.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm"><Plus className="size-4" />Ajouter un champ</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajouter un champ personnalisé</DialogTitle>
        </DialogHeader>
        <form action={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cf-name">Nom</Label>
            <Input id="cf-name" name="name" placeholder="Ex. Nombre de pages" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cf-description">Description (facultatif)</Label>
            <Textarea id="cf-description" name="description" rows={2} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cf-type">Type</Label>
            <Select value={fieldType} onValueChange={(v) => v && setFieldType(v as CustomFieldType)}>
              <SelectTrigger id="cf-type" className="w-full">
                <SelectValue placeholder="Texte court">{(v: string | null) => CUSTOM_FIELD_TYPE_LABELS[(v as CustomFieldType) ?? "text"]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.entries(CUSTOM_FIELD_TYPE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {fieldType === "select" && (
            <div className="space-y-1.5">
              <Label htmlFor="cf-options">Options (une par ligne)</Label>
              <Textarea id="cf-options" name="options" rows={3} placeholder={"Faible\nMoyenne\nÉlevée"} />
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="showInList" value="true" className="size-3.5" />
            Afficher comme colonne dans la liste des tâches
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isRequired" value="true" className="size-3.5" />
            Obligatoire
          </label>
          <Button type="submit" disabled={isPending} className="w-full">
            Créer le champ
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
