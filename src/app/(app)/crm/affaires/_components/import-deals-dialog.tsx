"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { parseCsv, detectColumnMapping, rowsToObjects } from "@/lib/crm/csv";
import { importDeals, type ImportDealRow } from "../actions";

type StageOption = { id: string; name: string };

const FIELD_ALIASES: Record<string, string[]> = {
  name: ["affaire", "nom de l'affaire", "name", "titre", "deal", "opportunite", "opportunité"],
  stageName: ["etape", "étape", "stage"],
  prospectEmail: ["email", "e-mail", "mail", "prospect email"],
  prospectFirstName: ["prenom", "prénom", "prospect prenom", "first name"],
  prospectLastName: ["nom", "nom prospect", "prospect nom", "last name"],
  prospectCompany: ["entreprise", "company", "societe", "société"],
  amount: ["montant", "amount", "montant potentiel"],
  currency: ["devise", "currency"],
  probability: ["probabilite", "probabilité", "probability"],
  priority: ["priorite", "priorité", "priority"],
  estimatedCloseDate: ["cloture", "clôture", "date cloture", "close date", "estimated close date"],
  status: ["statut", "status"],
  source: ["source"],
  note: ["note", "notes", "description", "commentaire"],
};

const FIELD_LABELS: Record<string, string> = {
  name: "Affaire",
  stageName: "Étape",
  prospectEmail: "Email prospect",
  prospectFirstName: "Prénom prospect",
  prospectLastName: "Nom prospect",
  prospectCompany: "Entreprise",
  amount: "Montant",
  currency: "Devise",
  probability: "Probabilité",
  priority: "Priorité",
  estimatedCloseDate: "Clôture estimée",
  status: "Statut",
  source: "Source",
  note: "Note",
};

export function ImportDealsDialog({
  pipelineId,
  stages,
}: {
  pipelineId: string;
  stages: StageOption[];
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [fileName, setFileName] = useState("");
  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  function reset() {
    setRows([]);
    setMapping({});
    setFileName("");
  }

  async function handleFile(file: File) {
    const text = await file.text();
    const { headers, rows: rawRows } = parseCsv(text);
    const detected = detectColumnMapping(headers, FIELD_ALIASES);
    setMapping(detected);
    setRows(rowsToObjects(rawRows, detected));
    setFileName(file.name);
  }

  function handleImport() {
    if (!hasMapping("name")) {
      toast.error("Le fichier doit contenir au minimum une colonne Affaire (nom).");
      return;
    }
    if (!hasMapping("prospectEmail") && !(hasMapping("prospectFirstName") && hasMapping("prospectLastName"))) {
      toast.error(
        "Le fichier doit contenir soit un email de prospect existant, soit un prénom + nom pour en créer un."
      );
      return;
    }

    const payload: ImportDealRow[] = rows.map((r) => ({
      name: r.name ?? "",
      stageName: r.stageName,
      prospectEmail: r.prospectEmail,
      prospectFirstName: r.prospectFirstName,
      prospectLastName: r.prospectLastName,
      prospectCompany: r.prospectCompany,
      amount: r.amount,
      currency: r.currency,
      probability: r.probability,
      priority: r.priority,
      estimatedCloseDate: r.estimatedCloseDate,
      status: r.status,
      source: r.source,
      note: r.note,
    }));

    startTransition(async () => {
      const result = await importDeals(pipelineId, stages, payload);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(
        `${result.imported} affaire${result.imported! > 1 ? "s" : ""} importée${result.imported! > 1 ? "s" : ""}` +
          (result.skipped ? ` (${result.skipped} ligne(s) ignorée(s))` : "")
      );
      router.refresh();
      setOpen(false);
      reset();
    });
  }

  const detectedFields = Object.keys(mapping);
  const hasMapping = (field: string) => mapping[field] !== undefined;
  const missingRequired =
    !hasMapping("name") ||
    (!hasMapping("prospectEmail") && !(hasMapping("prospectFirstName") && hasMapping("prospectLastName")));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button className="bg-accent-purple text-white hover:bg-accent-purple/90">
            <Upload className="size-4" />
            Importer un CSV
          </Button>
        }
      />
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Importer des affaires depuis un CSV</DialogTitle>
        </DialogHeader>

        {rows.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Chaque ligne doit contenir un nom d&apos;affaire, et soit l&apos;email
              d&apos;un prospect existant, soit un prénom + nom pour en créer un
              nouveau. L&apos;étape est associée par son nom au pipeline actuel («
              {stages.map((s) => s.name).join(", ")} ») ; à défaut, la première étape
              est utilisée.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
              }}
            />
            <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
              Choisir un fichier CSV
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {fileName} — {rows.length} ligne{rows.length > 1 ? "s" : ""} détectée
              {rows.length > 1 ? "s" : ""}
            </p>
            {missingRequired && (
              <p className="text-sm text-destructive">
                Colonnes requises non détectées (nom de l&apos;affaire, et email ou
                prénom + nom du prospect).
              </p>
            )}
            <div className="max-h-64 overflow-auto rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    {detectedFields.map((f) => (
                      <TableHead key={f}>{FIELD_LABELS[f] ?? f}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.slice(0, 5).map((row, i) => (
                    <TableRow key={i}>
                      {detectedFields.map((f) => (
                        <TableCell key={f}>{row[f]}</TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {rows.length > 5 && (
              <p className="text-xs text-muted-foreground">
                Aperçu limité aux 5 premières lignes — {rows.length} au total seront
                importées.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={reset}>
                Changer de fichier
              </Button>
              <Button
                onClick={handleImport}
                disabled={isPending || missingRequired}
                className="bg-accent-purple text-white hover:bg-accent-purple/90"
              >
                Importer {rows.length} affaire{rows.length > 1 ? "s" : ""}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
