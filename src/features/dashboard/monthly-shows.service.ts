import { dataSources, googleSheetQueryCsvUrl } from "../../config/data-sources";
import { loadAgentBookingTargets } from "./booking-goals.service";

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
  weeklyAppointmentsCreated: number | null;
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

function currentIsoWeek(): number {
  const date = new Date();
  const weekday = date.getDay() || 7;
  date.setDate(date.getDate() + 4 - weekday);
  const yearStart = new Date(date.getFullYear(), 0, 1);
  return Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

function spreadsheetColumn(index: number): string {
  let value = index + 1;
  let result = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

export async function loadMonthlyLeaderboard(signal?: AbortSignal): Promise<MonthlyLeaderboardData> {
  const source = dataSources.dashboardSheets.monthlyShows;
  const currentWeek = currentIsoWeek();
  const weekColumn = currentWeek >= 27 && currentWeek <= 52 ? spreadsheetColumn(currentWeek - 16) : null;
  const queryColumns = weekColumn ? `A,B,C,D,E,F,G,H,I,J,${weekColumn}` : "A,B,C,D,E,F,G,H,I,J";
  const response = await fetch(googleSheetQueryCsvUrl(source.spreadsheetId, source.sheetName, `select ${queryColumns}`), {
    ...(signal ? { signal } : {}),
    headers: { Accept: "text/csv" },
  });
  if (!response.ok) throw new Error("Could not load the monthly shows sheet.");
  const rows = parseCsv(await response.text());
  const metricHeaderIndex = rows.findIndex((row) =>
    findColumn(row, "agent") >= 0 && findColumn(row, "channel") >= 0 && findColumn(row, "metric") >= 0,
  );

  if (metricHeaderIndex >= 0) {
    const monthNumber = new Date().getMonth() + 1;
    const headers = rows[metricHeaderIndex]!;
    const monthIndex = rows.findIndex((row) => row.some((value) => normalized(value) === `month ${monthNumber}`));
    const monthColumn = monthIndex >= 0
      ? rows[monthIndex]!.findIndex((value) => normalized(value) === `month ${monthNumber}`)
      : headers.findIndex((value) => normalized(value) === String(monthNumber));
    if (monthColumn < 0) throw new Error("The monthly shows sheet does not contain the current month totals.");
    const weekIndex = rows.findIndex((row) => row.some((value) => normalized(value) === `week ${currentWeek}`));
    const weekColumnIndex = weekIndex >= 0 ? rows[weekIndex]!.findIndex((value) => normalized(value) === `week ${currentWeek}`) : -1;

    const agentColumn = findColumn(headers, "agent");
    const channelColumn = findColumn(headers, "channel");
    const metricColumn = findColumn(headers, "metric");
    const metricRows = new Map<string, Map<string, string[]>>();
    for (const row of rows.slice(metricHeaderIndex + 1)) {
      const email = normalized(row[agentColumn]);
      if (!email.includes("@") || normalized(row[channelColumn]) !== "all") continue;
      const metrics = metricRows.get(email) ?? new Map<string, string[]>();
      metrics.set(normalized(row[metricColumn]), row);
      metricRows.set(email, metrics);
    }

    const value = (metrics: Map<string, string[]>, name: string): string[] => metrics.get(normalized(name)) ?? [];
    const numeric = (metrics: Map<string, string[]>, name: string): number => numberAt(value(metrics, name), monthColumn);
    const rate = (metrics: Map<string, string[]>, name: string): string => rateAt(value(metrics, name), monthColumn);
    const agents = [...metricRows.entries()].map(([email, metrics]) => ({
      email,
      tickets: numeric(metrics, "Tickets"),
      attempted: numeric(metrics, "Attempted"),
      attemptedRate: rate(metrics, "Attempted %"),
      connected: numeric(metrics, "Connected"),
      connectRate: rate(metrics, "Connect rate"),
      qualified: numeric(metrics, "Qualified"),
      lost: numeric(metrics, "Lost"),
      appointmentsCreated: numeric(metrics, "Appts created"),
      weeklyAppointmentsCreated: weekColumnIndex >= 0 ? numberAt(value(metrics, "Appts created"), weekColumnIndex) : null,
      bookingFeeCollected: numeric(metrics, "Booking fee collected"),
      bookingFeeNotCollected: numeric(metrics, "Booking fee not collected"),
      bookingsOnTicket: numeric(metrics, "Bookings on ticket"),
      unmappedBookings: numeric(metrics, "Unmapped bookings"),
      scheduled: numeric(metrics, "Scheduled (appt date)"),
      scheduledFeeCollected: numeric(metrics, "Scheduled (appt date) - Booking fee collected"),
      scheduledFeeNotCollected: numeric(metrics, "Scheduled (appt date) - Booking fee not collected"),
      shows: numeric(metrics, "Show (appt date)"),
    }));
    const metadata = rows[0]?.[0] ?? "";
    const updatedAt = metadata.match(/Last updated:\s*(.+)/i)?.[1]?.trim() ?? "Unknown";
    const period = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date());
    return { period, updatedAt, agents };
  }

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
      weeklyAppointmentsCreated: null,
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
  const [leaderboard, targets] = await Promise.all([
    loadMonthlyLeaderboard(signal),
    loadAgentBookingTargets(displayName, email, signal),
  ]);
  const agent = leaderboard.agents.find((row) => row.email === email.trim().toLowerCase());
  if (!agent) throw new Error("The logged-in agent was not found in the monthly shows sheet.");
  return { actual: agent.appointmentsCreated, target: targets.monthly, updatedAt: leaderboard.updatedAt };
}
