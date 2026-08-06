"use client";

import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { ProfileRow } from "@/lib/crm/queries";

// Bouton "Changer de responsable" partagé par les barres d'actions
// groupées (Prospects et Affaires) — même popover, même comportement.
export function BulkOwnerButton({
  profiles,
  onSelect,
  disabled,
}: {
  profiles: ProfileRow[];
  onSelect: (ownerId: string) => void;
  disabled?: boolean;
}) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm" disabled={disabled}>
            <Users className="size-3.5" />
            Responsable
          </Button>
        }
      />
      <PopoverContent className="w-56 p-1" align="start">
        {profiles.map((profile) => (
          <button
            key={profile.id}
            type="button"
            onClick={() => onSelect(profile.id)}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
          >
            {profile.full_name || profile.email}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
