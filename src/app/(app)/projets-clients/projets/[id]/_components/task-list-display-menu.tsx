"use client";

import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Label } from "@/components/ui/label";
import { useTaskListDisplay, type TaskListColumns } from "./task-list-display-context";

const COLUMN_LABELS: Record<keyof TaskListColumns, string> = {
  priority: "Priorité",
  section: "Section",
  progress: "Progression des sous-tâches",
  participants: "Participants",
  dueDate: "Deadline",
};

export function TaskListDisplayMenu() {
  const { density, setDensity, columns, toggleColumn, resetColumns } = useTaskListDisplay();

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm">
            <SlidersHorizontal className="size-4" />
            Personnaliser l&apos;affichage
          </Button>
        }
      />
      <PopoverContent className="w-72 space-y-4" align="end">
        <div className="space-y-1.5">
          <Label>Densité</Label>
          <div className="flex gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={density === "comfortable" ? "default" : "outline"}
              onClick={() => setDensity("comfortable")}
              className="flex-1"
            >
              Confortable
            </Button>
            <Button
              type="button"
              size="sm"
              variant={density === "compact" ? "default" : "outline"}
              onClick={() => setDensity("compact")}
              className="flex-1"
            >
              Compacte
            </Button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Colonnes facultatives</Label>
          <div className="space-y-1">
            {(Object.keys(COLUMN_LABELS) as (keyof TaskListColumns)[]).map((key) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={columns[key]} onChange={() => toggleColumn(key)} className="size-3.5" />
                {COLUMN_LABELS[key]}
              </label>
            ))}
          </div>
        </div>

        <Button type="button" variant="ghost" size="sm" onClick={resetColumns} className="w-full">
          Rétablir l&apos;affichage par défaut
        </Button>
      </PopoverContent>
    </Popover>
  );
}
