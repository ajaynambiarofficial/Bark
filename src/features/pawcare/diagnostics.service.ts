export type DiagnosticCategory = "Laboratory" | "Procedures" | "Vaccination";

export interface DiagnosticServiceItem {
  id: string;
  category: DiagnosticCategory;
  name: string;
  sku: string;
  price: number | null;
  description: string;
  details: { label: string; value: string }[];
  vendor: string;
  productUrl: string;
}

export interface DiagnosticsResult {
  items: DiagnosticServiceItem[];
  failedSheets: DiagnosticCategory[];
}

import { dataSources, googleSheetCsvUrl } from "../../config/data-sources";

const { spreadsheetId, sheets } = dataSources.diagnostics;
const sources: { category: DiagnosticCategory; gid: string }[] = [
  { category: "Laboratory", gid: sheets.laboratory },
  { category: "Procedures", gid: sheets.procedures },
  { category: "Procedures", gid: sheets.consultation },
  { category: "Vaccination", gid: sheets.vaccination },
];

function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index]!;
    if (quoted) {
      if (char === '"' && csv[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ""));
    if (row.some((cell) => cell.trim())) rows.push(row);
  }
  return rows;
}

function price(value: string | undefined): number | null {
  if (!value?.trim()) return null;
  const parsed = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function details(...values: [string, string | undefined][]) {
  return values.filter((entry): entry is [string, string] => Boolean(entry[1]?.trim())).map(([label, value]) => ({ label, value: value.trim() }));
}

function toItem(category: DiagnosticCategory, row: string[], rowIndex: number): DiagnosticServiceItem | null {
  if (category === "Laboratory") {
    const name = row[2]?.trim();
    if (!name || name.toLowerCase() === "test name") return null;
    return {
      id: `lab-${row[1]?.trim() || rowIndex}`,
      category,
      name,
      sku: row[1]?.trim() ?? "",
      price: price(row[7]),
      description: "",
      details: details(["Processing", row[13]], ["Sample", row[14]], ["Volume", row[15]], ["Effective date", row[10]]),
      vendor: "",
      productUrl: row[16]?.trim() ?? "",
    };
  }
  if (category === "Procedures") {
    const surgery = row[4]?.trim().startsWith("BARK-SURGERIES-") ?? false;
    const name = row[1]?.trim();
    if (!name || name.toLowerCase() === "bark service name" || (!surgery && row[0]?.trim().toLowerCase() !== "procedures")) return null;
    return {
      id: `procedure-${(surgery ? row[4] : row[2])?.trim() || rowIndex}`,
      category,
      name,
      sku: (row[4]?.trim() ? row[4] : row[2])?.trim() ?? "",
      price: surgery ? price(row[5]) : price(row[9]),
      description: surgery ? row[6]?.trim() ?? "" : "",
      details: details(["Pet / size", row[3]], ["Effective date", row[7]]),
      vendor: "",
      productUrl: surgery ? "" : row[16]?.trim() ?? "",
    };
  }

  const name = row[1]?.trim();
  if (!name || name.toLowerCase() === "service name") return null;
  return {
    id: `vaccine-${row[2]?.trim() || rowIndex}`,
    category,
    name,
    sku: row[2]?.trim() ?? "",
    price: price(row[9]),
    description: row[16]?.trim() ?? "",
    details: details(["Category", row[0]], ["Pet / size", row[4]], ["Effective date", row[3]], ["Duration", row[15]]),
    vendor: "",
    productUrl: "",
  };
}

async function fetchSheet(category: DiagnosticCategory, gid: string, signal?: AbortSignal): Promise<DiagnosticServiceItem[]> {
  const url = googleSheetCsvUrl(spreadsheetId, gid);
  const response = await fetch(url, { ...(signal ? { signal } : {}), headers: { Accept: "text/csv" } });
  if (!response.ok) throw new Error(`Could not load ${category} data.`);
  const rows = parseCsv(await response.text());
  const headerIndex = rows.findIndex((row) => row.some((cell) => cell.trim()));
  return rows.slice(headerIndex + 1).map((row, index) => toItem(category, row, index + headerIndex + 2)).filter((item): item is DiagnosticServiceItem => item !== null);
}

export async function loadDiagnosticServices(signal?: AbortSignal): Promise<DiagnosticsResult> {
  const results = await Promise.all(sources.map(async (source) => {
    try {
      return { category: source.category, items: await fetchSheet(source.category, source.gid, signal) };
    } catch (error) {
      if (signal?.aborted) throw error;
      return { category: source.category, items: [] as DiagnosticServiceItem[] };
    }
  }));
  const failedSheets = results.filter((result) => result.items.length === 0).map((result) => result.category);
  return { items: results.flatMap((result) => result.items), failedSheets };
}
