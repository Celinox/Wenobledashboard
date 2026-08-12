"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { sendCommercialEmail, getSendableSendersAction } from "@/lib/email/send-actions";
import { getEmailTemplatesForWorkspace } from "@/lib/email/template-actions";
import { resolveTemplateVariables, type TemplateVariableContext } from "@/lib/email/templates";
import type { SendableEmailSender } from "@/lib/email/queries";
import type { EmailTemplate } from "@/lib/email/templates";

// Composeur partagé Affaire + Prospect, quel que soit le pipeline (CRM,
// Vente, R1/R2/R3...) — un seul composant, jamais de logique divergente par
// module (§13/§14 du chantier e-mail).
export function EmailComposeDialog({
  open,
  onOpenChange,
  prospectId,
  dealId,
  defaultTo,
  replyThreadId,
  templateContext,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prospectId: string;
  dealId?: string | null;
  defaultTo?: string[];
  replyThreadId?: string | null;
  templateContext?: TemplateVariableContext;
  onSent?: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [senders, setSenders] = useState<SendableEmailSender[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [senderId, setSenderId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [to, setTo] = useState((defaultTo ?? []).join(", "));
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [missingVariables, setMissingVariables] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTo((defaultTo ?? []).join(", "));
    setSubject("");
    setBody("");
    setTemplateId("");
    setMissingVariables([]);
    setLoadError(null);
    Promise.all([getSendableSendersAction(), getEmailTemplatesForWorkspace()])
      .then(([s, t]) => {
        setSenders(s);
        setSenderId(s.find((x) => x.is_default)?.id ?? s[0]?.id ?? "");
        setTemplates(t);
      })
      .catch(() => setLoadError("Impossible de charger les adresses d'envoi."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function applyTemplate(templateId: string) {
    const template = templates.find((t) => t.id === templateId);
    if (!template) return;
    const resolved = resolveTemplateVariables(template, templateContext ?? {});
    setSubject(resolved.subject);
    setBody(resolved.body);
    setMissingVariables(resolved.missingVariables);
  }

  function submit() {
    if (missingVariables.length > 0) {
      toast.error(`Variable(s) non résolue(s) : ${missingVariables.map((v) => `{{${v}}}`).join(", ")}`);
      return;
    }
    if (!senderId || !to.trim() || !subject.trim() || !body.trim()) {
      toast.error("Adresse d'envoi, destinataire, objet et message sont requis.");
      return;
    }

    const fd = new FormData();
    fd.set("senderId", senderId);
    fd.set("to", to);
    fd.set("cc", cc);
    fd.set("bcc", bcc);
    fd.set("subject", subject);
    fd.set("body", body);
    fd.set("prospectId", prospectId);
    if (dealId) fd.set("dealId", dealId);
    if (replyThreadId) fd.set("replyThreadId", replyThreadId);

    startTransition(async () => {
      const result = await sendCommercialEmail(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("E-mail envoyé.");
      onOpenChange(false);
      onSent?.();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{replyThreadId ? "Répondre" : "Nouveau message"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          {loadError && <p className="text-sm text-destructive">{loadError}</p>}

          {senders.length === 0 && !loadError ? (
            <p className="text-sm text-muted-foreground">
              Aucune adresse d&apos;envoi disponible — configure un domaine vérifié dans Paramètres &gt; E-mail.
            </p>
          ) : (
            <>
              <Select value={senderId} onValueChange={(v) => setSenderId(v ?? "")}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Adresse d'envoi">
                    {(v: string | null) => {
                      const s = senders.find((x) => x.id === v);
                      return s ? `${s.local_part}@${s.domain}` : "Adresse d'envoi";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {senders.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.local_part}@{s.domain}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {templates.length > 0 && (
                <Select
                  value={templateId}
                  onValueChange={(v) => {
                    const next = v ?? "";
                    setTemplateId(next);
                    if (next) applyTemplate(next);
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Utiliser un modèle" />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="À : jean@entreprise.com" />

              <button
                type="button"
                onClick={() => setShowCcBcc((v) => !v)}
                className="flex items-center gap-1 text-xs text-muted-foreground"
              >
                {showCcBcc ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                Cc / Cci
              </button>
              {showCcBcc && (
                <div className="grid grid-cols-2 gap-2">
                  <Input value={cc} onChange={(e) => setCc(e.target.value)} placeholder="Cc" />
                  <Input value={bcc} onChange={(e) => setBcc(e.target.value)} placeholder="Cci" />
                </div>
              )}

              <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Objet" />
              <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message" rows={8} />

              {missingVariables.length > 0 && (
                <p className="text-xs text-warning">
                  ⚠ Variable(s) non résolue(s) : {missingVariables.map((v) => `{{${v}}}`).join(", ")} — l&apos;envoi est bloqué tant qu&apos;elles ne sont pas remplacées.
                </p>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" disabled={isPending} onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="button" onClick={submit} disabled={isPending || senders.length === 0} className="min-w-28">
            {isPending ? "Envoi…" : "Envoyer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
