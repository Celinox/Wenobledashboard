export type CalendarViewMode = "day" | "week" | "month" | "planning" | "availability";

function startOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function mondayOf(d: Date): Date {
  const copy = startOfDay(d);
  const day = copy.getDay() || 7;
  copy.setDate(copy.getDate() - day + 1);
  return copy;
}

export function computeRange(view: CalendarViewMode, anchor: Date): { from: Date; to: Date; days: Date[] } {
  if (view === "day") {
    const from = startOfDay(anchor);
    const to = new Date(from);
    to.setDate(to.getDate() + 1);
    return { from, to, days: [from] };
  }
  if (view === "week" || view === "availability") {
    const from = mondayOf(anchor);
    const to = new Date(from);
    to.setDate(to.getDate() + 7);
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(from);
      d.setDate(d.getDate() + i);
      return d;
    });
    return { from, to, days };
  }
  if (view === "month") {
    const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const from = mondayOf(firstOfMonth);
    const lastOfMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    const to = new Date(mondayOf(lastOfMonth));
    to.setDate(to.getDate() + 7);
    const days: Date[] = [];
    const cursor = new Date(from);
    while (cursor.getTime() < to.getTime()) {
      days.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return { from, to, days };
  }
  // planning : 30 prochains jours
  const from = startOfDay(anchor);
  const to = new Date(from);
  to.setDate(to.getDate() + 30);
  const days = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(from);
    d.setDate(d.getDate() + i);
    return d;
  });
  return { from, to, days };
}

export function shiftAnchor(view: CalendarViewMode, anchor: Date, direction: 1 | -1): Date {
  const copy = new Date(anchor);
  if (view === "day") copy.setDate(copy.getDate() + direction);
  else if (view === "week" || view === "availability") copy.setDate(copy.getDate() + 7 * direction);
  else if (view === "month") copy.setMonth(copy.getMonth() + direction);
  else copy.setDate(copy.getDate() + 30 * direction);
  return copy;
}
