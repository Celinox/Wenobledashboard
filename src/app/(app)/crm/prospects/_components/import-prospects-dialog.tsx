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
import { importProspects, type ImportProspectRow } from "../actions";

const FIELD_ALIASES: Record<string, string[]> = {
  firstName: ["prenom", "first name", "firstname", "prénom"],
  lastName: ["nom", "last name", "lastname"],
  company: ["entreprise", "company", "societe", "société"],
  email: ["email", "e-mail", "mail"],
  phone: ["telephone", "téléphone", "phone", "tel"],
  jobTitle: ["poste", "job title", "fonction", "titre"],
  status: ["statut", "status"],
  source: ["source"],
  location: ["localisation", "location", "ville", "region"],
  note: ["note", "notes", "commentaire"],
};

const FIELD_LABELS: Record<string, string> = {
  firstName: "Prénom",
  lastName: "Nom",
  company: "Entreprise",
  email: "Email",
  phone: "Téléphone",
  jobTitle: "Poste",
  status: "Statut",
  source: "Source",
  location: "Localisation",
  note: "Note",
};

export function ImportProspectsDialog() {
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
    if (mapping.firstName === undefined || mapping.lastName === undefined) {
      toast.error("Le fichier doit contenir au minimum une colonne Prénom et Nom.");
      return;
    }

    const payload: ImportProspectRow[] = rows.map((r) => ({
      firstName: r.firstName ?? "",
      lastName: r.lastName ?? "",
      company: r.company,
      email: r.email,
      phone: r.phone,
      jobTitle: r.jobTitle,
      status: r.status,
      source: r.source,
      location: r.location,
      note: r.note,
    }));

    startTransition(async () => {
      const result = await importProspects(payload);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(
        `${result.imported} prospect${result.imported! > 1 ? "s" : ""} importé${result.imported! > 1 ? "s" : ""}` +
          (result.skipped ? ` (${result.skipped} ligne(s) ignorée(s))` : "")
      );
      router.refresh();
      setOpen(false);
      reset();
    });
  }

  const detectedFields = Object.keys(mapping);
  const missingRequired = mapping.firstName === undefined || mapping.lastName === undefined;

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
          <DialogTitle>Importer des prospects depuis un CSV</DialogTitle>
        </DialogHeader>

        {rows.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Le fichier doit contenir au minimum une colonne prénom et nom. Colonnes
              reconnues automatiquement : entreprise, email, téléphone, poste, statut,
              source, localisation, note.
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
                Colonnes Prénom et/ou Nom non détectées. Vérifie les en-têtes du fichier.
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
                Importer {rows.length} prospect{rows.length > 1 ? "s" : ""}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
