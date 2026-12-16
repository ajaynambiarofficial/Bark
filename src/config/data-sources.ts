/**
 * Central registry for data sources used by dashboard screens.
 *
 * Update this file when a dashboard's API or external data source moves.
 * VITE_API_URL can still override the internal API base at build time.
 */
const configuredApiBase = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
export const apiBaseUrl = (configuredApiBase || "/api").replace(/\/$/, "");

export const dataSources = {
  internalApi: {
    baseUrl: apiBaseUrl,
    dashboardSummary: `${apiBaseUrl}/dashboard/summary`,
    bookingAgentTypes: `${apiBaseUrl}/dashboard/booking-agent-types`,
    bookings: `${apiBaseUrl}/bookings`,
    calendarEvents: `${apiBaseUrl}/calendar/events`,
    escalations: `${apiBaseUrl}/escalations`,
    escalationOwners: `${apiBaseUrl}/escalations/owners`,
    customerSearch: `${apiBaseUrl}/customers/search`,
  },
  dashboardSheets: {
    bookingsForDay: {
      spreadsheetId: "1EyTmbBSkZMvL5JolKuo8xxOkguYGUKpTJTzlN68n5hM",
      sheetName: "Today Snapshot",
    },
    agentProductivity: {
      spreadsheetId: "1EyTmbBSkZMvL5JolKuo8xxOkguYGUKpTJTzlN68n5hM",
      sheetName: "Agent Productivity (Live)",
    },
    monthlyShows: {
      spreadsheetId: "1EyTmbBSkZMvL5JolKuo8xxOkguYGUKpTJTzlN68n5hM",
      sheetName: "Agent_Perf_V2",
    },
    monthlyShowGoals: {
      spreadsheetId: "1IEbFIkSBYq4RdcNglcy7AEwv2TywpfE9Zbi3xeu7Nso",
      sheetName: "Goal | OND",
    },
    roster: {
      spreadsheetId: "1IEbFIkSBYq4RdcNglcy7AEwv2TywpfE9Zbi3xeu7Nso",
      sheetName: " Roster 2.0",
    },
  },
  diagnostics: {
    spreadsheetId: "1rf9G4Nx74hJrKLmpI-SiYE8juJAeULZ1BM2wfaJJKA0",
    sheets: {
      laboratory: "1836417393",
      procedures: "1232899285",
      vaccination: "88598449",
      consultation: "18017299",
    },
  },
} as const;

export function googleSheetCsvUrl(spreadsheetId: string, gid: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`;
}

export function googleSheetQueryCsvUrl(spreadsheetId: string, sheetName: string, query?: string): string {
  const queryParameter = query ? `&tq=${encodeURIComponent(query)}` : "";
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}${queryParameter}`;
}
