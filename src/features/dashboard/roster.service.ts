import { dataSources, googleSheetQueryCsvUrl } from "../../config/data-sources";

export interface RosterDay {
  dateKey: string;
  label: string;
  status: "working" | "off" | "unlisted" | "unmatched" | "ambiguous";
  shift: string;
}

function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index]!;
    if (quoted) {
      if (char === '"' && csv[index + 1] === '"') { field += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += char;
  }
  if (field.length || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  return rows;
}

function dateKeyInIndia(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function nextDateKey(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + 1)).toISOString().slice(0, 10);
}

function dateKeyFromHeader(value: string): string | null {
  const text = value.trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return `${iso[1]}-${iso[2]!.padStart(2, "0")}-${iso[3]!.padStart(2, "0")}`;
  const match = text.match(/^(\d{1,2})[-\s/]([A-Za-z]{3,})[-\s/](\d{2,4})$/);
  if (!match) return null;
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const month = months.indexOf(match[2]!.slice(0, 3).toLowerCase());
  if (month < 0) return null;
  const year = Number(match[3]!.length === 2 ? `20${match[3]}` : match[3]);
  return `${year}-${String(month + 1).padStart(2, "0")}-${match[1]!.padStart(2, "0")}`;
}

function normalizeName(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
}

function labelFor(key: string, offset: "today" | "tomorrow"): string {
  const date = new Date(`${key}T12:00:00+05:30`);
  const formatted = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }).format(date);
  return `${offset === "today" ? "Today" : "Tomorrow"}, ${formatted}`;
}

function dayResult(dateKey: string, label: string, cell: string | undefined, matchStatus: "matched" | "unmatched" | "ambiguous", datePresent: boolean): RosterDay {
  if (matchStatus === "unmatched") return { dateKey, label, status: "unmatched", shift: "Name not found in roster" };
  if (matchStatus === "ambiguous") return { dateKey, label, status: "ambiguous", shift: "Multiple matching names" };
  if (!datePresent) return { dateKey, label, status: "unlisted", shift: "Date not listed" };
  const shift = cell?.trim() ?? "";
  if (!shift) return { dateKey, label, status: "unlisted", shift: "No shift listed" };
  const code = shift.toUpperCase().replace(/[.\s_-]/g, "");
  const offLabels: Record<string, string> = { WO: "Week off", COFF: "Comp off", EL: "Elected leave", SL: "Sick leave" };
  if (offLabels[code]) return { dateKey, label, status: "off", shift: offLabels[code]! };
  return { dateKey, label, status: "working", shift };
}

export async function loadMyRoster(displayName: string, email: string, signal?: AbortSignal): Promise<RosterDay[]> {
  const source = dataSources.dashboardSheets.roster;
  const response = await fetch(googleSheetQueryCsvUrl(source.spreadsheetId, source.sheetName), {
    ...(signal ? { signal } : {}),
    headers: { Accept: "text/csv" },
  });
  if (!response.ok) throw new Error("Could not load the Roster 2.0 sheet.");
  const rows = parseCsv(await response.text());
  const headerIndex = rows.findIndex((row) => row.some((cell) => cell.trim().toLowerCase() === "agency") && row.some((cell) => cell.trim().toLowerCase() === "name"));
  if (headerIndex < 0) throw new Error("The roster sheet does not contain the expected headers.");
  const headers = rows[headerIndex]!;
  const agencyColumn = headers.findIndex((cell) => cell.trim().toLowerCase() === "agency");
  const nameColumn = headers.findIndex((cell) => cell.trim().toLowerCase() === "name");
  if (nameColumn < 0) throw new Error("The roster sheet does not contain a Name column.");
  const today = dateKeyInIndia();
  const wantedDates = [today, nextDateKey(today)];
  const dateColumns = new Map<string, number>();
  headers.forEach((cell, index) => { const dateKey = dateKeyFromHeader(cell); if (dateKey && wantedDates.includes(dateKey)) dateColumns.set(dateKey, index); });
  const dataRows = rows.slice(headerIndex + 1);
  const scheduleRows = agencyColumn >= 0 ? dataRows.filter((row) => Boolean(row[agencyColumn]?.trim())) : dataRows;
  const normalizedRows = scheduleRows.map((row) => ({ row, name: normalizeName(row[nameColumn] ?? "") })).filter((item) => item.name);
  const emailName = email.split("@")[0] ?? "";
  const exactKeys = new Set([displayName, emailName].map(normalizeName).filter(Boolean));
  const exactMatches = normalizedRows.filter((item) => exactKeys.has(item.name));
  const titleWords = new Set(["dr", "mr", "mrs", "ms", "miss"]);
  const firstName = displayName.trim().split(/\s+/).find((part) => !titleWords.has(normalizeName(part))) ?? "";
  const fallbackKeys = new Set([firstName, ...emailName.split(/[._-]+/)].map(normalizeName).filter((key) => key.length > 1));
  const fallbackMatches = normalizedRows.filter((item) => fallbackKeys.has(item.name));
  const matches = exactMatches.length ? exactMatches : fallbackMatches;
  const uniqueRow = matches.length === 1 ? matches[0] : undefined;
  const matchStatus = matches.length === 1 ? "matched" : matches.length ? "ambiguous" : "unmatched";
  return wantedDates.map((dateKey, index) => {
    const offset = index === 0 ? "today" : "tomorrow";
    const col = dateColumns.get(dateKey);
    return dayResult(dateKey, labelFor(dateKey, offset), col === undefined ? undefined : uniqueRow?.row[col], matchStatus, col !== undefined);
  });
}
