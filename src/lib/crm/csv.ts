export type ParsedCsv = {
  headers: string[];
  rows: string[][];
};

// Parseur CSV minimal : gère les guillemets, les virgules et points-virgules échappés.
export function parseCsv(text: string): ParsedCsv {
  const delimiter = text.slice(0, text.indexOf("\n")).includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      pushField();
    } else if (char === "\r") {
      // ignore
    } else if (char === "\n") {
      pushRow();
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) pushRow();

  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.trim() !== ""));
  const [headers, ...dataRows] = nonEmptyRows;
  return { headers: (headers ?? []).map((h) => h.trim()), rows: dataRows };
}

function normalizeHeader(header: string) {
  return header
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

// Associe chaque en-tête détecté à un champ cible connu, via une liste d'alias.
export function detectColumnMapping(
  headers: string[],
  fieldAliases: Record<string, string[]>
) {
  const normalizedHeaders = headers.map(normalizeHeader);
  const mapping: Record<string, number> = {};

  for (const [field, aliases] of Object.entries(fieldAliases)) {
    const normalizedAliases = aliases.map(normalizeHeader);
    const index = normalizedHeaders.findIndex((h) => normalizedAliases.includes(h));
    if (index !== -1) mapping[field] = index;
  }

  return mapping;
}

export function rowsToObjects(
  rows: string[][],
  mapping: Record<string, number>
): Record<string, string>[] {
  return rows.map((row) => {
    const obj: Record<string, string> = {};
    for (const [field, index] of Object.entries(mapping)) {
      obj[field] = (row[index] ?? "").trim();
    }
    return obj;
  });
}
