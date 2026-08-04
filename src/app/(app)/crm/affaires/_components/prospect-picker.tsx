"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { createProspect } from "../../prospects/actions";

type ProspectOption = {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
};

export function ProspectPicker({
  prospects,
  value,
  onChange,
  onProspectCreated,
  currentProfileId,
}: {
  prospects: ProspectOption[];
  value?: string;
  onChange: (id: string) => void;
  onProspectCreated: (prospect: ProspectOption) => void;
  currentProfileId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"list" | "create">("list");
  const [search, setSearch] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [company, setCompany] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const selected = prospects.find((p) => p.id === value);

  function resetCreateForm() {
    setMode("list");
    setFirstName("");
    setLastName("");
    setCompany("");
  }

  function handleCreate() {
    if (!firstName.trim() || !lastName.trim()) {
      toast.error("Prénom et nom sont requis.");
      return;
    }
    if (!currentProfileId) {
      toast.error("Impossible de déterminer le responsable par défaut.");
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("firstName", firstName.trim());
      fd.set("lastName", lastName.trim());
      fd.set("company", company.trim());
      fd.set("ownerId", currentProfileId);

      const result = await createProspect(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }

      toast.success("Prospect créé");
      router.refresh();
      onProspectCreated({
        id: result.prospectId!,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        company: company.trim() || null,
      });
      onChange(result.prospectId!);
      resetCreateForm();
      setOpen(false);
    });
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) resetCreateForm();
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="w-full justify-between font-normal"
          >
            {selected
              ? `${selected.first_name} ${selected.last_name}`
              : "Choisir un prospect"}
            <ChevronsUpDown className="size-4 opacity-50" />
          </Button>
        }
      />
      <PopoverContent className="w-(--anchor-width) p-0" align="start">
        {mode === "list" ? (
          <Command>
            <CommandInput
              placeholder="Rechercher un prospect..."
              value={search}
              onValueChange={setSearch}
            />
            <CommandList>
              <CommandEmpty>Aucun prospect trouvé.</CommandEmpty>
              <CommandGroup>
                {prospects.map((prospect) => (
                  <CommandItem
                    key={prospect.id}
                    value={`${prospect.first_name} ${prospect.last_name} ${prospect.company ?? ""}`}
                    onSelect={() => {
                      onChange(prospect.id);
                      setOpen(false);
                    }}
                  >
                    <Check
                      className={cn(
                        "size-4",
                        value === prospect.id ? "opacity-100" : "opacity-0"
                      )}
                    />
                    {prospect.first_name} {prospect.last_name}
                    {prospect.company ? ` — ${prospect.company}` : ""}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
            <div className="border-t border-border p-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => {
                  setFirstName(search);
                  setMode("create");
                }}
              >
                <Plus className="size-4" />
                Créer un nouveau prospect
              </Button>
            </div>
          </Command>
        ) : (
          <div className="space-y-2 p-3">
            <p className="text-sm font-medium">Nouveau prospect</p>
            <Input
              placeholder="Prénom"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
            <Input
              placeholder="Nom"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
            <Input
              placeholder="Entreprise (optionnel)"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
            />
            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="flex-1"
                onClick={() => setMode("list")}
              >
                Annuler
              </Button>
              <Button
                type="button"
                size="sm"
                className="flex-1"
                disabled={isPending}
                onClick={handleCreate}
              >
                Créer
              </Button>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
