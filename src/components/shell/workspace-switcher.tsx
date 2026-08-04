"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Building2, ChevronsUpDown, Plus, Check } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createWorkspace, switchWorkspace } from "@/lib/workspace/actions";

export type WorkspaceOption = { id: string; name: string };

export function WorkspaceSwitcher({
  current,
  workspaces,
}: {
  current: WorkspaceOption;
  workspaces: WorkspaceOption[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [createOpen, setCreateOpen] = useState(false);

  function handleSwitch(id: string) {
    if (id === current.id) return;
    startTransition(async () => {
      const result = await switchWorkspace(id);
      if (result?.error) toast.error(result.error);
    });
  }

  async function handleCreate(formData: FormData) {
    const result = await createWorkspace(formData);
    if (result?.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Workspace créé");
    setCreateOpen(false);
    router.refresh();
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-sidebar-accent"
          disabled={isPending}
        >
          <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-accent-purple/10 text-accent-purple">
            <Building2 className="size-4" />
          </div>
          <span className="flex-1 truncate font-medium">{current.name}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          {workspaces.map((w) => (
            <DropdownMenuItem key={w.id} onClick={() => handleSwitch(w.id)}>
              <span className="flex-1 truncate">{w.name}</span>
              {w.id === current.id && <Check className="size-3.5" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" />
            Créer un workspace
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <form action={handleCreate}>
            <DialogHeader>
              <DialogTitle>Créer un workspace</DialogTitle>
              <DialogDescription>
                Un workspace isole complètement ses données (affaires, prospects, sources,
                abonnements...) des autres — utile pour gérer plusieurs entreprises séparément.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5 py-4">
              <Label htmlFor="workspace-name">Nom du workspace</Label>
              <Input id="workspace-name" name="name" placeholder="Ex : Ma deuxième entreprise" required />
            </div>
            <DialogFooter>
              <Button type="submit">Créer</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
