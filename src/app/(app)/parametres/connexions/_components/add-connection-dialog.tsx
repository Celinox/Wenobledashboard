"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createApiConnection } from "@/lib/integrations/actions";
import {
  AUTH_TYPE_LABELS,
  CATEGORY_LABELS,
  type AuthType,
  type ConnectionTestResult,
  type IntegrationProvider,
} from "@/lib/integrations/types";

const FORM_AUTH_TYPES: AuthType[] = ["api_key", "bearer_token", "basic_auth", "custom_credentials"];

export function AddConnectionDialog({
  providers,
  open,
  onOpenChange,
}: {
  providers: IntegrationProvider[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [step, setStep] = useState<"gallery" | "form" | "result">("gallery");
  const [search, setSearch] = useState("");
  const [selectedProvider, setSelectedProvider] = useState<IntegrationProvider | null>(null);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  const [name, setName] = useState("");
  const [authType, setAuthType] = useState<AuthType>("api_key");
  const [secret, setSecret] = useState("");
  const [isPersonal, setIsPersonal] = useState(false);

  function reset() {
    setStep("gallery");
    setSelectedProvider(null);
    setTestResult(null);
    setName("");
    setAuthType("api_key");
    setSecret("");
    setIsPersonal(false);
    setSearch("");
  }

  const filteredProviders = providers.filter(
    (p) =>
      !search.trim() ||
      p.name.toLowerCase().includes(search.trim().toLowerCase()) ||
      CATEGORY_LABELS[p.category].toLowerCase().includes(search.trim().toLowerCase())
  );

  function selectProvider(provider: IntegrationProvider) {
    if (!provider.is_available) {
      toast.error("Cette intégration n'a pas encore d'adaptateur réel — bientôt disponible.");
      return;
    }
    if (provider.auth_type === "oauth2") {
      toast.error("Cette intégration se connecte via OAuth — pas encore disponible dans cette version.");
      return;
    }
    setSelectedProvider(provider);
    setName(provider.name);
    setAuthType(provider.auth_type === "none" ? "api_key" : provider.auth_type);
    setStep("form");
  }

  function handleSubmit() {
    if (!selectedProvider || !name.trim()) {
      toast.error("Le nom de la connexion est requis.");
      return;
    }
    if (!secret.trim()) {
      toast.error("Un identifiant/secret est requis pour cette méthode d'authentification.");
      return;
    }
    startTransition(async () => {
      const fd = new FormData();
      fd.set("providerId", selectedProvider.id);
      fd.set("name", name.trim());
      fd.set("authType", authType);
      fd.set("secret", secret.trim());
      fd.set("isPersonal", String(isPersonal));

      const result = await createApiConnection(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setTestResult(result.testResult ?? null);
      setStep("result");
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) reset();
      }}
    >
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        {step === "gallery" && (
          <>
            <DialogHeader>
              <DialogTitle>Ajouter une connexion</DialogTitle>
              <DialogDescription>
                Seules les intégrations avec un adaptateur réel peuvent être connectées
                aujourd&apos;hui — les autres sont marquées « Bientôt disponible ».
              </DialogDescription>
            </DialogHeader>
            <Input
              placeholder="Rechercher une intégration..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="grid max-h-[50vh] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
              {filteredProviders.map((p) => (
                <button
                  key={p.id}
                  onClick={() => selectProvider(p)}
                  disabled={!p.is_available}
                  className={`rounded-md border border-border p-3 text-left transition-colors ${
                    p.is_available ? "hover:border-accent-purple hover:bg-surface-subtle" : "opacity-50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="font-medium">{p.name}</p>
                    <Badge variant={p.is_available ? "secondary" : "outline"} className="text-[10px]">
                      {p.is_available ? "Disponible" : "Bientôt disponible"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {CATEGORY_LABELS[p.category]} · {AUTH_TYPE_LABELS[p.auth_type]}
                  </p>
                  {p.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{p.description}</p>
                  )}
                </button>
              ))}
            </div>
          </>
        )}

        {step === "form" && selectedProvider && (
          <>
            <DialogHeader>
              <Button
                variant="ghost"
                size="sm"
                className="mb-1 w-fit px-0 text-muted-foreground"
                onClick={() => setStep("gallery")}
              >
                <ArrowLeft className="size-3.5" />
                Retour
              </Button>
              <DialogTitle>Connecter {selectedProvider.name}</DialogTitle>
              <DialogDescription>
                La connexion sera testée réellement auprès de l&apos;API de {selectedProvider.name} avant
                d&apos;être marquée « Connecté ».
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Nom de la connexion</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Méthode d&apos;authentification</Label>
                <Select value={authType} onValueChange={(v) => setAuthType((v as AuthType) ?? "api_key")}>
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v: string | null) => AUTH_TYPE_LABELS[(v as AuthType) ?? "api_key"]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {FORM_AUTH_TYPES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {AUTH_TYPE_LABELS[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{authType === "basic_auth" ? "Identifiant:secret" : "Clé API / token"}</Label>
                <Input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} />
                <p className="text-xs text-muted-foreground">
                  Chiffré côté serveur, jamais réaffiché en clair après enregistrement.
                </p>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={isPersonal}
                  onChange={(e) => setIsPersonal(e.target.checked)}
                  className="size-4 accent-accent-orange"
                />
                Connexion personnelle (pas partagée avec le reste de l&apos;équipe)
              </label>
            </div>

            <DialogFooter>
              <Button onClick={handleSubmit} disabled={isPending} className="w-full">
                {isPending ? "Test de connexion en cours..." : "Connecter et tester"}
              </Button>
            </DialogFooter>
          </>
        )}

        {step === "result" && testResult && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                {testResult.success ? (
                  <CheckCircle2 className="size-5 text-emerald-600" />
                ) : (
                  <XCircle className="size-5 text-destructive" />
                )}
                {testResult.success ? "Connexion réussie" : "Connexion échouée"}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-2 text-sm">
              <p>{testResult.message}</p>
              {testResult.responseTimeMs != null && (
                <p className="text-muted-foreground">Temps de réponse : {testResult.responseTimeMs} ms</p>
              )}
              {testResult.success && testResult.capabilitiesDiscovered && (
                <div>
                  <p className="font-medium">Capacités détectées ({testResult.capabilitiesDiscovered.length})</p>
                  <ul className="mt-1 list-inside list-disc text-muted-foreground">
                    {testResult.capabilitiesDiscovered.map((c) => (
                      <li key={c.name}>{c.name}</li>
                    ))}
                  </ul>
                </div>
              )}
              {!testResult.success && testResult.recommendedAction && (
                <p className="text-muted-foreground">Action recommandée : {testResult.recommendedAction}</p>
              )}
            </div>
            <DialogFooter>
              <Button
                className="w-full"
                onClick={() => {
                  onOpenChange(false);
                  reset();
                }}
              >
                Fermer
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
