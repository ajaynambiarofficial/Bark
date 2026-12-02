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
  lunchBreak: string;
  followUpBreak: string;
  totalBreak: string;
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

export async function loadAgentProductivity(signal?: AbortSignal): Promise<AgentProductivityData> {
  const source = dataSources.dashboardSheets.agentProductivity;
  const response = await fetch(googleSheetQueryCsvUrl(source.spreadsheetId, source.sheetName), {
    ...(signal ? { signal } : {}),
    headers: { Accept: "text/csv" },
  });
  if (!response.ok) throw new Error("Could not load the Agent Productivity sheet.");
  const rows = parseCsv(await response.text());
  const agents = rows.slice(5)
    .filter((row) => textAt(row, 1) && textAt(row, 1).toUpperCase() !== "TOTAL")
    .map((row) => ({
      loginName: textAt(row, 1),
      loginTime: textAt(row, 2),
      lastCall: textAt(row, 3),
      inboundCalls: countAt(row, 4),
      outboundCalls: countAt(row, 5),
      calls: countAt(row, 6),
      talkTime: textAt(row, 7),
      averageInboundTalkTime: textAt(row, 8),
      tickets: countAt(row, 9),
      clinicInboundTickets: countAt(row, 10),
      clinicOutboundTickets: countAt(row, 11),
      confirmationTickets: countAt(row, 12),
      retentionTickets: countAt(row, 13),
      followUpsDue: countAt(row, 14),
      followUpsAttempted: countAt(row, 15),
      followUpsDnpu: countAt(row, 16),
      teaBreak: textAt(row, 17),
      lunchBreak: textAt(row, 19),
      followUpBreak: textAt(row, 21),
      totalBreak: textAt(row, 27),
    }));
  return {
    reportDate: textAt(rows[0], 0).replace(/^Agent productivity,\s*/i, ""),
    updatedAt: textAt(rows[2], 0).replace(/^Updated\s*/i, ""),
    agents,
  };
}

export function normalizeAgentLogin(value: string): string {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]/g, "");
}
