"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronsUpDown, Loader2, Plus } from "lucide-react";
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
import { createProspect, searchProspects } from "../../prospects/actions";

type ProspectOption = {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
};

// Recherche débouncée côté serveur (searchProspects) au lieu de filtrer une
// liste complète passée en props — un workspace avec des milliers de
// prospects (import Pipedrive) ne doit jamais tout charger juste pour ce
// combobox. `initialLabel` permet d'afficher le prospect déjà sélectionné
// (fiche affaire existante) sans avoir à le rechercher.
export function ProspectPicker({
  value,
  initialLabel,
  onChange,
  currentProfileId,
}: {
  value?: string;
  initialLabel?: string;
  onChange: (id: string, label: string) => void;
  currentProfileId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"list" | "create">("list");
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<ProspectOption[]>([]);
  const [selectedLabel, setSelectedLabel] = useState(initialLabel ?? "");
  const [isSearching, setIsSearching] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [company, setCompany] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!search.trim()) {
      setResults([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    const requestId = ++requestIdRef.current;
    debounceRef.current = setTimeout(async () => {
      const result = await searchProspects(search);
      if (requestId !== requestIdRef.current) return; // réponse obsolète (recherche déjà changée)
      setIsSearching(false);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setResults(result.prospects);
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [search]);

  function resetCreateForm() {
    setMode("list");
    setFirstName("");
    setLastName("");
    setCompany("");
  }

  function selectProspect(prospect: ProspectOption) {
    const label = `${prospect.first_name} ${prospect.last_name}`;
    onChange(prospect.id, label);
    setSelectedLabel(label);
    setOpen(false);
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
      selectProspect({
        id: result.prospectId!,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        company: company.trim() || null,
      });
      resetCreateForm();
    });
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          resetCreateForm();
          setSearch("");
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="w-full justify-between font-normal"
          >
            {selectedLabel || "Choisir un prospect"}
            <ChevronsUpDown className="size-4 opacity-50" />
          </Button>
        }
      />
      <PopoverContent className="w-(--anchor-width) p-0" align="start">
        {mode === "list" ? (
          <Command shouldFilter={false}>
            <CommandInput
              placeholder="Rechercher un prospect..."
              value={search}
              onValueChange={setSearch}
            />
            <CommandList>
              {isSearching ? (
                <div className="flex items-center justify-center py-4 text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                </div>
              ) : (
                <>
                  <CommandEmpty>
                    {search.trim() ? "Aucun prospect trouvé." : "Tape pour rechercher un prospect."}
                  </CommandEmpty>
                  <CommandGroup>
                    {results.map((prospect) => (
                      <CommandItem
                        key={prospect.id}
                        value={prospect.id}
                        onSelect={() => selectProspect(prospect)}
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
                </>
              )}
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
