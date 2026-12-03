import { dataSources, googleSheetQueryCsvUrl } from "../../config/data-sources";

export interface MonthlyShowsData {
  actual: number;
  target: number;
  updatedAt: string;
}

export interface MonthlyAgentPerformance {
  email: string;
  tickets: number;
  attempted: number;
  attemptedRate: string;
  connected: number;
  connectRate: string;
  qualified: number;
  lost: number;
  appointmentsCreated: number;
  bookingFeeCollected: number;
  bookingFeeNotCollected: number;
  bookingsOnTicket: number;
  unmappedBookings: number;
  scheduled: number;
  scheduledFeeCollected: number;
  scheduledFeeNotCollected: number;
  shows: number;
}

export interface MonthlyLeaderboardData {
  period: string;
  updatedAt: string;
  agents: MonthlyAgentPerformance[];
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
  return (value ?? "").trim().toLocaleLowerCase();
}

function findColumn(headers: string[], expected: string): number {
  return headers.findIndex((header) => normalized(header) === expected.toLocaleLowerCase());
}

function numberAt(row: string[], column: number): number {
  const value = Number((row[column] ?? "").replace(/,/g, "").replace(/%$/, ""));
  return Number.isFinite(value) ? value : 0;
}

function rateAt(row: string[], column: number): string {
  const value = row[column]?.trim() ?? "0";
  return value.endsWith("%") ? value : `${value}%`;
}

function normalizeAgentName(value: string | undefined): string {
  return normalized(value).replace(/\s+/g, " ");
}

function agentNameMatches(sheetName: string, displayName: string, email: string): boolean {
  const candidate = normalizeAgentName(sheetName);
  const names = [normalizeAgentName(displayName), normalizeAgentName(email.split("@")[0]?.replace(/[._-]+/g, " "))].filter(Boolean);
  return names.some((name) => candidate === name || (name.split(" ")[0] === candidate && candidate.length >= 3));
}

async function loadMonthlyShowGoal(displayName: string, email: string, signal?: AbortSignal): Promise<number> {
  const source = dataSources.dashboardSheets.monthlyShowGoals;
  const response = await fetch(googleSheetQueryCsvUrl(source.spreadsheetId, source.sheetName), {
    ...(signal ? { signal } : {}),
    headers: { Accept: "text/csv" },
  });
  if (!response.ok) throw new Error("Could not load the monthly show goals sheet.");
  const rows = parseCsv(await response.text());
  const headerIndex = rows.findIndex((row) => findColumn(row, "name") >= 0 && findColumn(row, "walkins goal") >= 0);
  if (headerIndex < 0) throw new Error("The monthly show goals sheet does not contain its expected columns.");
  const headers = rows[headerIndex]!;
  const columns = { month: findColumn(headers, "month"), name: findColumn(headers, "name"), target: findColumn(headers, "walkins goal") };
  const currentMonth = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date()).toLocaleLowerCase();
  const goalRows = rows.slice(headerIndex + 1).filter((candidate) => {
    const month = normalizeAgentName(candidate[columns.month]);
    return Boolean(month) && agentNameMatches(candidate[columns.name] ?? "", displayName, email) && numberAt(candidate, columns.target) > 0;
  });
  const row = goalRows.find((candidate) => normalizeAgentName(candidate[columns.month]) === currentMonth) ?? goalRows[0];
  const target = row ? numberAt(row, columns.target) : 0;
  if (!target) throw new Error("The logged-in agent does not have a walk-in goal for the current month.");
  return target;
}

export async function loadMonthlyLeaderboard(signal?: AbortSignal): Promise<MonthlyLeaderboardData> {
  const source = dataSources.dashboardSheets.monthlyShows;
  const response = await fetch(googleSheetQueryCsvUrl(source.spreadsheetId, source.sheetName), {
    ...(signal ? { signal } : {}),
    headers: { Accept: "text/csv" },
  });
  if (!response.ok) throw new Error("Could not load the monthly shows sheet.");
  const rows = parseCsv(await response.text());
  const headerIndex = rows.findIndex((row) => {
    const mergedTitleContainsAgent = /MTD V2\b.*\bAgent\b/i.test(row[0] ?? "");
    return (findColumn(row, "agent") >= 0 || mergedTitleContainsAgent) && findColumn(row, "show (appt date)") >= 0;
  });
  if (headerIndex < 0) throw new Error("The monthly shows sheet does not contain its expected column headers.");

  const headers = rows[headerIndex]!;
  const columns = {
    email: findColumn(headers, "agent") >= 0 ? findColumn(headers, "agent") : 0,
    tickets: findColumn(headers, "tickets"),
    attempted: findColumn(headers, "attempted"),
    attemptedRate: findColumn(headers, "attempted %"),
    connected: findColumn(headers, "connected"),
    connectRate: findColumn(headers, "connect rate"),
    qualified: findColumn(headers, "qualified"),
    lost: findColumn(headers, "lost"),
    appointmentsCreated: findColumn(headers, "appts created"),
    bookingFeeCollected: findColumn(headers, "booking fee collected"),
    bookingFeeNotCollected: findColumn(headers, "booking fee not collected"),
    bookingsOnTicket: findColumn(headers, "bookings on ticket"),
    unmappedBookings: findColumn(headers, "unmapped bookings"),
    scheduled: findColumn(headers, "scheduled (appt date)"),
    scheduledFeeCollected: findColumn(headers, "scheduled (appt date) - booking fee collected"),
    scheduledFeeNotCollected: findColumn(headers, "scheduled (appt date) - booking fee not collected"),
    shows: findColumn(headers, "show (appt date)"),
  };
  const agents = rows.slice(headerIndex + 1)
    .filter((row) => normalized(row[columns.email]).includes("@"))
    .map((row) => ({
      email: normalized(row[columns.email]),
      tickets: numberAt(row, columns.tickets),
      attempted: numberAt(row, columns.attempted),
      attemptedRate: rateAt(row, columns.attemptedRate),
      connected: numberAt(row, columns.connected),
      connectRate: rateAt(row, columns.connectRate),
      qualified: numberAt(row, columns.qualified),
      lost: numberAt(row, columns.lost),
      appointmentsCreated: numberAt(row, columns.appointmentsCreated),
      bookingFeeCollected: numberAt(row, columns.bookingFeeCollected),
      bookingFeeNotCollected: numberAt(row, columns.bookingFeeNotCollected),
      bookingsOnTicket: numberAt(row, columns.bookingsOnTicket),
      unmappedBookings: numberAt(row, columns.unmappedBookings),
      scheduled: numberAt(row, columns.scheduled),
      scheduledFeeCollected: numberAt(row, columns.scheduledFeeCollected),
      scheduledFeeNotCollected: numberAt(row, columns.scheduledFeeNotCollected),
      shows: numberAt(row, columns.shows),
    }));
  const metadata = rows[0]?.[0] ?? "";
  const updatedAt = metadata.match(/Last updated:\s*(.+?)(?:\s+Agent\b|$)/i)?.[1]?.trim() ?? "Unknown";
  const period = metadata.match(/Month-to-Date\s*\(([^)]+)\)/i)?.[1]?.trim() ?? "Month to date";
  return { period, updatedAt, agents };
}

export async function loadMonthlyShows(email: string, displayName = "", signal?: AbortSignal): Promise<MonthlyShowsData> {
  const leaderboard = await loadMonthlyLeaderboard(signal);
  const agent = leaderboard.agents.find((row) => row.email === email.trim().toLowerCase());
  if (!agent) throw new Error("The logged-in agent was not found in the monthly shows sheet.");
  const target = await loadMonthlyShowGoal(displayName, email, signal);
  return { actual: agent.shows, target, updatedAt: leaderboard.updatedAt };
}
