import { Skeleton } from "@/components/ui/skeleton";

// Squelette générique affiché par les fichiers `loading.tsx` pendant qu'une
// route sous (app) recharge ses données côté serveur — le shell (sidebar,
// header) reste monté, seul ce bloc remplace la zone de contenu. Volontairement
// générique plutôt qu'un skeleton sur-mesure par page : l'objectif est
// d'éliminer l'écran blanc pendant la transition, pas de reproduire
// exactement chaque mise en page.
export function PageSkeleton({ variant = "list" }: { variant?: "list" | "board" | "grid" | "detail" }) {
  if (variant === "board") {
    return (
      <div className="flex h-full flex-col gap-4 p-8">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-8 w-32" />
        </div>
        <div className="flex flex-1 gap-4 overflow-hidden">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex w-72 shrink-0 flex-col gap-3">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === "grid") {
    return (
      <div className="space-y-4 p-8">
        <Skeleton className="h-8 w-56" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (variant === "detail") {
    return (
      <div className="space-y-5 p-8">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-4 w-40" />
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 p-8">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-72" />
      <div className="mt-4 space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}
