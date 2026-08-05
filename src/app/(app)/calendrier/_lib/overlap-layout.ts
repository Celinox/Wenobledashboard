// Moteur de placement des événements simultanés — regroupe les événements qui
// se chevauchent (transitivement, pas seulement deux à deux) puis leur
// attribue une colonne, façon calendrier professionnel. Jamais deux
// événements dessinés exactement l'un sur l'autre.
export type OverlapLayout = { column: number; columnCount: number };

export function layoutOverlaps<T>(items: T[], getStart: (item: T) => number, getEnd: (item: T) => number): Map<T, OverlapLayout> {
  const layout = new Map<T, OverlapLayout>();
  if (items.length === 0) return layout;

  const sorted = [...items].sort((a, b) => {
    const startDiff = getStart(a) - getStart(b);
    if (startDiff !== 0) return startDiff;
    return getEnd(b) - getStart(b) - (getEnd(a) - getStart(a));
  });

  // 1. Regroupe en clusters d'événements transitivement chevauchants (A touche
  // B, B touche C => A, B, C dans le même cluster même si A et C ne se
  // touchent pas directement).
  let cluster: T[] = [];
  let clusterMaxEnd = -Infinity;
  const clusters: T[][] = [];

  for (const item of sorted) {
    if (cluster.length > 0 && getStart(item) >= clusterMaxEnd) {
      clusters.push(cluster);
      cluster = [];
      clusterMaxEnd = -Infinity;
    }
    cluster.push(item);
    clusterMaxEnd = Math.max(clusterMaxEnd, getEnd(item));
  }
  if (cluster.length > 0) clusters.push(cluster);

  // 2. Dans chaque cluster, assigne la première colonne libre (glouton).
  for (const clusterItems of clusters) {
    const columnEndTimes: number[] = [];
    const columnByItem = new Map<T, number>();

    for (const item of clusterItems) {
      const start = getStart(item);
      let assigned = -1;
      for (let col = 0; col < columnEndTimes.length; col++) {
        if (columnEndTimes[col] <= start) {
          assigned = col;
          break;
        }
      }
      if (assigned === -1) {
        assigned = columnEndTimes.length;
        columnEndTimes.push(getEnd(item));
      } else {
        columnEndTimes[assigned] = getEnd(item);
      }
      columnByItem.set(item, assigned);
    }

    const columnCount = columnEndTimes.length;
    for (const item of clusterItems) {
      layout.set(item, { column: columnByItem.get(item) ?? 0, columnCount });
    }
  }

  return layout;
}
