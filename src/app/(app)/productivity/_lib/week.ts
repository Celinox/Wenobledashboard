export function mondayOfIso(dateIso: string): string {
  const d = new Date(`${dateIso}T00:00:00`);
  const day = d.getDay() || 7;
  d.setDate(d.getDate() - day + 1);
  return d.toISOString().slice(0, 10);
}

export function weekDaysFromMonday(mondayIso: string): string[] {
  const monday = new Date(`${mondayIso}T00:00:00`);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

export function shiftWeek(mondayIso: string, direction: 1 | -1): string {
  const d = new Date(`${mondayIso}T00:00:00`);
  d.setDate(d.getDate() + 7 * direction);
  return d.toISOString().slice(0, 10);
}

export function weekLabel(mondayIso: string): string {
  const monday = new Date(`${mondayIso}T00:00:00`);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const sameMonth = monday.getMonth() === sunday.getMonth();
  const fmt = (d: Date, withMonth: boolean) => d.toLocaleDateString("fr-FR", withMonth ? { day: "numeric", month: "long" } : { day: "numeric" });
  return `Semaine du ${fmt(monday, !sameMonth)} au ${fmt(sunday, true)}`;
}
