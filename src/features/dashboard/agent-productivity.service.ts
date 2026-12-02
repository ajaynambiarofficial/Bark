import { dataSources, googleSheetQueryCsvUrl } from "../../config/data-sources";

export interface AgentProductivity {
  loginName: string;
  loginTime: string;
  lastCall: string;
  calls: number;
  inboundCalls: number;
  outboundCalls: number;
  talkTime: string;
  averageInboundTalkTime: string;
  tickets: number;
  clinicInboundTickets: number;
  clinicOutboundTickets: number;
  confirmationTickets: number;
  retentionTickets: number;
  followUpsDue: number;
  followUpsAttempted: number;
  followUpsDnpu: number;
  teaBreak: string;
  teaBreakCount: number;
  lunchBreak: string;
  lunchBreakCount: number;
  followUpBreak: string;
  followUpBreakCount: number;
  meetingBreak: string;
  meetingBreakCount: number;
  otherAuxBreak: string;
  otherAuxBreakCount: number;
  totalBreak: string;
  totalBreakCount: number;
}

export interface AgentProductivityData {
  reportDate: string;
  updatedAt: string;
  agents: AgentProductivity[];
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

function textAt(row: string[] | undefined, column: number): string {
  return row?.[column]?.trim() ?? "";
}

function countAt(row: string[], column: number): number {
  const value = Number(textAt(row, column).replace(/,/g, ""));
  return Number.isFinite(value) ? value : 0;
}

function findColumn(headers: string[], predicate: (header: string) => boolean): number {
  return headers.findIndex((header) => predicate(header.toLocaleLowerCase().trim()));
}

function findCountColumnAfter(headers: string[], anchor: string): number {
  const anchorIndex = findColumn(headers, (header) => header === anchor.toLocaleLowerCase());
  return headers.findIndex((header, index) => index > anchorIndex && header.toLocaleLowerCase().trim() === "count");
}

export async function loadAgentProductivity(signal?: AbortSignal): Promise<AgentProductivityData> {
  const source = dataSources.dashboardSheets.agentProductivity;
  const response = await fetch(googleSheetQueryCsvUrl(source.spreadsheetId, source.sheetName), {
    ...(signal ? { signal } : {}),
    headers: { Accept: "text/csv" },
  });
  if (!response.ok) throw new Error("Could not load the Agent Productivity sheet.");
  const rows = parseCsv(await response.text());
  // The Google Visualization CSV export flattens the sheet's merged title,
  // notes, and update-time rows into the first cell, so the visible header row
  // is not at a fixed offset. Find it by its stable labels instead.
  const headerIndex = rows.findIndex((row) => row.some((cell) => cell.trim().toLocaleLowerCase() === "agent") && row.some((cell) => cell.trim().toLocaleLowerCase() === "login"));
  if (headerIndex < 0) throw new Error("The Agent Productivity sheet does not contain its expected column headers.");
  const headers = rows[headerIndex]!;
  const columns = {
    agent: findColumn(headers, (header) => header === "agent"),
    login: findColumn(headers, (header) => header === "login"),
    lastCall: findColumn(headers, (header) => header === "last call"),
    inboundCalls: findColumn(headers, (header) => header === "calls inbound"),
    outboundCalls: findColumn(headers, (header) => header === "outbound"),
    calls: findColumn(headers, (header) => header === "total calls"),
    talkTime: findColumn(headers, (header) => header === "talk time"),
    averageInboundTalkTime: findColumn(headers, (header) => header === "avg ib talk"),
    tickets: findColumn(headers, (header) => header.startsWith("tickets") && header.endsWith("total")),
    clinicInboundTickets: findColumn(headers, (header) => header === "clinic ib"),
    clinicOutboundTickets: findColumn(headers, (header) => header === "clinic ob"),
    confirmationTickets: findColumn(headers, (header) => header === "confirmation"),
    retentionTickets: findColumn(headers, (header) => header === "retention / other"),
    followUpsDue: findColumn(headers, (header) => header.startsWith("follow-ups due") && header.endsWith("due")),
    followUpsAttempted: findColumn(headers, (header) => header === "attempted"),
    followUpsDnpu: findColumn(headers, (header) => header === "dnpu"),
    teaBreak: findColumn(headers, (header) => header === "tea time"),
    teaBreakCount: findCountColumnAfter(headers, "tea time"),
    lunchBreak: findColumn(headers, (header) => header === "lunch time"),
    lunchBreakCount: findCountColumnAfter(headers, "lunch time"),
    followUpBreak: findColumn(headers, (header) => header === "follow-up time"),
    followUpBreakCount: findCountColumnAfter(headers, "follow-up time"),
    meetingBreak: findColumn(headers, (header) => header === "meeting time"),
    meetingBreakCount: findCountColumnAfter(headers, "meeting time"),
    otherAuxBreak: findColumn(headers, (header) => header === "other aux time"),
    otherAuxBreakCount: findCountColumnAfter(headers, "other aux time"),
    totalBreak: findColumn(headers, (header) => header === "total break time"),
    totalBreakCount: findCountColumnAfter(headers, "total break time"),
  };
  const dataRows = rows.slice(headerIndex + 1);
  const agents = dataRows
    .filter((row) => textAt(row, columns.agent) && textAt(row, columns.agent).toUpperCase() !== "TOTAL")
    .map((row) => ({
      loginName: textAt(row, columns.agent),
      loginTime: textAt(row, columns.login),
      lastCall: textAt(row, columns.lastCall),
      inboundCalls: countAt(row, columns.inboundCalls),
      outboundCalls: countAt(row, columns.outboundCalls),
      calls: countAt(row, columns.calls),
      talkTime: textAt(row, columns.talkTime),
      averageInboundTalkTime: textAt(row, columns.averageInboundTalkTime),
      tickets: countAt(row, columns.tickets),
      clinicInboundTickets: countAt(row, columns.clinicInboundTickets),
      clinicOutboundTickets: countAt(row, columns.clinicOutboundTickets),
      confirmationTickets: countAt(row, columns.confirmationTickets),
      retentionTickets: countAt(row, columns.retentionTickets),
      followUpsDue: countAt(row, columns.followUpsDue),
      followUpsAttempted: countAt(row, columns.followUpsAttempted),
      followUpsDnpu: countAt(row, columns.followUpsDnpu),
      teaBreak: textAt(row, columns.teaBreak),
      teaBreakCount: countAt(row, columns.teaBreakCount),
      lunchBreak: textAt(row, columns.lunchBreak),
      lunchBreakCount: countAt(row, columns.lunchBreakCount),
      followUpBreak: textAt(row, columns.followUpBreak),
      followUpBreakCount: countAt(row, columns.followUpBreakCount),
      meetingBreak: textAt(row, columns.meetingBreak),
      meetingBreakCount: countAt(row, columns.meetingBreakCount),
      otherAuxBreak: textAt(row, columns.otherAuxBreak),
      otherAuxBreakCount: countAt(row, columns.otherAuxBreakCount),
      totalBreak: textAt(row, columns.totalBreak),
      totalBreakCount: countAt(row, columns.totalBreakCount),
    }));
  const metadata = textAt(rows[0], 0);
  const reportDate = metadata.match(/Agent productivity,\s*(.+?)(?=\s+Calls\s*=|$)/i)?.[1]?.trim() ?? "Today";
  const updatedAt = metadata.match(/Updated\s+(.+?)(?:\s+#\s*$|$)/i)?.[1]?.trim() ?? "Unknown";
  return {
    reportDate,
    updatedAt,
    agents,
  };
}

export function normalizeAgentLogin(value: string): string {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]/g, "");
}
