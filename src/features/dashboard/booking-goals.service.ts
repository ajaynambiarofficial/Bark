import { dataSources, googleSheetQueryCsvUrl } from "../../config/data-sources";

export interface AgentBookingTargets {
  daily: number;
  weekly: number;
  monthly: number;
  monthLabel: string;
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

function normalized(value: string | undefined): string {
  return (value ?? "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function columnIndex(row: string[], label: string): number {
  return row.findIndex((value) => normalized(value) === normalized(label));
}

function numberAt(row: string[], index: number): number | null {
  if (index < 0) return null;
  const value = Number((row[index] ?? "").replace(/,/g, "").replace(/₹/g, "").trim());
  return Number.isFinite(value) && value > 0 ? value : null;
}

function monthParts(date: Date): { month: number; label: string } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", month: "numeric", year: "numeric" }).formatToParts(date);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const year = parts.find((part) => part.type === "year")?.value ?? String(date.getFullYear());
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", month: "long" }).format(date);
  return { month, label: `${name} ${year}` };
}

function goalTabForMonth(month: number, defaultTab: string): string {
  if ([7, 8, 9].includes(month)) return "Goal | JAS";
  if ([10, 11].includes(month)) return "Goal | Oct & Nov";
  if (month === 12) return "Goal | Dec";
  return defaultTab;
}

function matchesAgent(sheetName: string, displayName: string, email: string): boolean {
  const candidate = normalized(sheetName);
  const possibleNames = [
    normalized(displayName),
    normalized(email.split("@")[0]?.replace(/[._-]+/g, " ")),
  ].filter(Boolean);
  return possibleNames.some((name) => candidate === name);
}

export async function loadAgentBookingTargets(displayName: string, email: string, signal?: AbortSignal): Promise<AgentBookingTargets> {
  const source = dataSources.dashboardSheets.monthlyShowGoals;
  const currentMonth = monthParts(new Date());
  const sheetName = goalTabForMonth(currentMonth.month, source.sheetName);
  const response = await fetch(googleSheetQueryCsvUrl(source.spreadsheetId, sheetName), {
    ...(signal ? { signal } : {}),
    headers: { Accept: "text/csv" },
  });
  if (!response.ok) throw new Error(`Could not load the ${currentMonth.label} booking goals sheet.`);

  const rows = parseCsv(await response.text());
  const headerIndex = rows.findIndex((row) => columnIndex(row, "Name") >= 0 && columnIndex(row, "Bookings (appointments)") >= 0);
  if (headerIndex < 0) throw new Error("The booking goals sheet is missing the Bookings (appointments) column.");
  const headers = rows[headerIndex]!;
  const nameColumn = columnIndex(headers, "Name");
  const monthlyColumn = columnIndex(headers, "Bookings (appointments)");
  const dailyHeader = rows[headerIndex + 1] ?? [];
  const dailyColumn = columnIndex(dailyHeader, "Bookings / day (appts)");
  const goalRow = rows.slice(headerIndex + 2).find((row) => matchesAgent(row[nameColumn] ?? "", displayName, email));
  if (!goalRow) throw new Error(`No booking goal was found for ${displayName || email}.`);

  const daily = numberAt(goalRow, dailyColumn);
  const monthly = numberAt(goalRow, monthlyColumn);
  if (!daily || !monthly) throw new Error(`The booking goals row for ${displayName || email} is incomplete.`);
  return { daily, weekly: daily * 6, monthly, monthLabel: currentMonth.label };
}
