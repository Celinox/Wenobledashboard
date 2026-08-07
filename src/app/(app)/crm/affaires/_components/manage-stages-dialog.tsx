"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ManageStagesPanel } from "./manage-stages-panel";

export function ManageStagesDialog({ pipelineId }: { pipelineId: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) router.refresh();
      }}
    >
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Settings2 className="size-4" />
        Gérer les étapes
      </Button>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Étapes du pipeline</DialogTitle>
        </DialogHeader>
        {open && <ManageStagesPanel pipelineId={pipelineId} />}
      </DialogContent>
    </Dialog>
  );
}
