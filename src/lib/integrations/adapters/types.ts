// Interface commune à tous les adaptateurs API (section 5). Les composants
// frontend n'appellent jamais une API externe directement : ils passent
// toujours par un adaptateur, appelé depuis une Server Action.
import type { ConnectionTestResult } from "../types";

export type ApiCredentials = {
  secret: string | null;
  externalAccountId?: string | null;
};

export interface ApiAdapter {
  readonly providerSlug: string;
  testConnection(credentials: ApiCredentials): Promise<ConnectionTestResult>;
  getCapabilities(): { key: string; name: string; description: string; direction: "in" | "out" | "bidirectional" }[];
}

// Erreur explicite pour tout adaptateur pas encore branché sur une vraie
// API — ne jamais renvoyer un faux succès pour combler l'absence
// d'implémentation réelle (section 16).
export class AdapterNotImplementedError extends Error {
  constructor(providerSlug: string) {
    super(
      `Aucun adaptateur réel n'est encore branché pour « ${providerSlug} ». Cette intégration reste indisponible tant qu'une vraie configuration (clé/API/OAuth) n'a pas été fournie.`
    );
    this.name = "AdapterNotImplementedError";
  }
}
