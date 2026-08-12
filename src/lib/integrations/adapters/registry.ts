import type { ApiAdapter } from "./types";
import { PappersApiAdapter } from "./pappers";
import { QontoApiAdapter } from "./qonto";
import { FirefliesApiAdapter } from "./fireflies";
import { UbersuggestApiAdapter } from "./ubersuggest";
import { ClaudeApiAdapter } from "./claude";
import { ResendEmailAdapter } from "@/lib/email/adapters/resend";

// Point d'entrée unique pour retrouver l'adaptateur d'un fournisseur —
// ajouter un nouveau logiciel se limite à écrire son adaptateur puis
// l'enregistrer ici, jamais à disperser des `if (provider === ...)` dans
// l'interface (section 30).
const registry: Record<string, ApiAdapter> = {
  pappers: new PappersApiAdapter(),
  qonto: new QontoApiAdapter(),
  fireflies: new FirefliesApiAdapter(),
  ubersuggest: new UbersuggestApiAdapter(),
  claude: new ClaudeApiAdapter(),
  resend: new ResendEmailAdapter(),
};

export function getAdapter(providerSlug: string): ApiAdapter | null {
  return registry[providerSlug] ?? null;
}
