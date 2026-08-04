// Structure conforme (section 5), pas encore branchée sur une vraie requête
// API Anthropic — voir qonto.ts pour le raisonnement (seul Pappers est
// réellement testable dans cette tranche, par choix explicite).
import { AdapterNotImplementedError, type ApiAdapter, type ApiCredentials } from "./types";
import type { ConnectionTestResult } from "../types";

export class ClaudeApiAdapter implements ApiAdapter {
  readonly providerSlug = "claude";

  async testConnection(_credentials: ApiCredentials): Promise<ConnectionTestResult> {
    return {
      success: false,
      message: "Aucun adaptateur réel n'est branché pour Claude dans cet environnement.",
      errorCode: "not_implemented",
      recommendedAction: "Fournir une clé API Anthropic réelle pour activer un test de connexion réel.",
    };
  }

  getCapabilities() {
    return [
      { key: "generate_proposal", name: "Générer une proposition", description: "Rédiger une proposition commerciale à partir d'une affaire.", direction: "out" as const },
      { key: "summarize_notes", name: "Résumer des notes", description: "Synthétiser les notes d'une fiche.", direction: "out" as const },
    ];
  }

  async generateProposal(): Promise<never> {
    throw new AdapterNotImplementedError(this.providerSlug);
  }
}
