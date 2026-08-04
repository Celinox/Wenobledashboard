"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { getCalendarPermissionsAction, grantCalendarPermission, revokeCalendarPermission } from "@/lib/calendar/actions";
import { CALENDAR_PERMISSION_LABELS, type CalendarPermission } from "@/lib/calendar/types";

const ASSIGNABLE_PERMISSIONS: CalendarPermission[] = ["view_availability", "view_details", "create", "edit_own", "edit_all", "manage"];

export function CalendarSharingDialog({ calendarId, calendarName, members, onClose }: { calendarId: string; calendarName: string; members: { id: string; name: string }[]; onClose: () => void }) {
  const [permissions, setPermissions] = useState<{ user_id: string; permission: string }[]>([]);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  useEffect(() => {
    getCalendarPermissionsAction(calendarId).then((data) => setPermissions(data.map((d) => ({ user_id: d.user_id, permission: d.permission }))));
  }, [calendarId]);

  function has(userId: string, permission: string) {
    return permissions.some((p) => p.user_id === userId && p.permission === permission);
  }

  function toggle(userId: string, permission: CalendarPermission) {
    const fd = new FormData();
    fd.set("calendarId", calendarId);
    fd.set("userId", userId);
    fd.set("permission", permission);
    startTransition(async () => {
      const alreadyHas = has(userId, permission);
      const result = alreadyHas ? await revokeCalendarPermission(fd) : await grantCalendarPermission(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setPermissions((prev) => (alreadyHas ? prev.filter((p) => !(p.user_id === userId && p.permission === permission)) : [...prev, { user_id: userId, permission }]));
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Accès — {calendarName}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="p-1">Membre</th>
                {ASSIGNABLE_PERMISSIONS.map((p) => (
                  <th key={p} className="p-1 text-center font-normal">
                    {CALENDAR_PERMISSION_LABELS[p]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id} className="border-t border-border">
                  <td className="p-1 text-foreground">{m.name}</td>
                  {ASSIGNABLE_PERMISSIONS.map((p) => (
                    <td key={p} className="p-1 text-center">
                      <input type="checkbox" checked={has(m.id, p)} disabled={isPending} onChange={() => toggle(m.id, p)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end pt-2">
          <Button variant="ghost" onClick={onClose}>
            Fermer
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
