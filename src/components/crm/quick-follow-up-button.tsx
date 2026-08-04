"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { createTask } from "@/lib/crm/server-actions/tasks";

function addDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function QuickFollowUpButton({
  title,
  assigneeId,
  dealId,
  prospectId,
  onCreated,
}: {
  title: string;
  assigneeId: string;
  dealId?: string;
  prospectId?: string;
  onCreated?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [customDate, setCustomDate] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function schedule(dueDate: string) {
    const fd = new FormData();
    fd.set("title", title);
    fd.set("type", "follow_up");
    fd.set("assigneeId", assigneeId);
    fd.set("dueDate", dueDate);
    fd.set("priority", "normal");
    if (dealId) fd.set("dealId", dealId);
    if (prospectId) fd.set("prospectId", prospectId);

    startTransition(async () => {
      const result = await createTask(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Relance planifiée");
      router.refresh();
      onCreated?.();
      setOpen(false);
    });
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm">
            <Clock className="size-4" />
            Planifier une relance
          </Button>
        }
      />
      <PopoverContent className="w-56 space-y-1 p-2" align="start">
        <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => schedule(addDays(0))} disabled={isPending}>
          Aujourd&apos;hui
        </Button>
        <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => schedule(addDays(1))} disabled={isPending}>
          Demain
        </Button>
        <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => schedule(addDays(3))} disabled={isPending}>
          Dans 3 jours
        </Button>
        <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => schedule(addDays(7))} disabled={isPending}>
          Dans une semaine
        </Button>
        <div className="flex items-center gap-1 pt-1">
          <Input
            type="date"
            value={customDate}
            onChange={(e) => setCustomDate(e.target.value)}
            className="h-8"
          />
          <Button
            size="sm"
            disabled={isPending || !customDate}
            onClick={() => schedule(customDate)}
          >
            OK
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
