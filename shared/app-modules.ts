export const APP_MODULES = [
  { key: "team.home", group: "Team", label: "Home", description: "The team home dashboard.", path: "/welcome" },
  { key: "team.global-search", group: "Team", label: "Global search", description: "Search accessible records and app sections from the header.", path: "/welcome" },
  { key: "team.leaderboard", group: "Team", label: "Leaderboard", description: "Month-to-date sales agent results ranked by shows.", path: "/leaderboard" },
  { key: "team.agent-stats", group: "Team", label: "Agent Stats", description: "Review live and month-to-date performance across the sales team.", path: "/agent-stats" },
  { key: "team.bookings", group: "Team", label: "Bookings", description: "Team booking queue and clinic bookings.", path: "/bookings" },
  { key: "team.calendar", group: "Team", label: "Calendar", description: "Shared team calendar.", path: "/calendar" },
  { key: "team.escalations", group: "Team", label: "Escalations", description: "Escalations, feature requests, and bug reports.", path: "/escalations" },
  { key: "team.guide", group: "Team", label: "Guide", description: "Team guide and operating instructions.", path: "/guide" },
  { key: "team.notice-board", group: "Team", label: "Notice Board", description: "Company notices and acknowledgements.", path: "/notice-board" },
  { key: "team.team-email", group: "Team", label: "Team Email", description: "Draft and send email updates to the team.", path: "/team-email" },
  { key: "team.audio-transcription", group: "Team", label: "Audio transcription", description: "Upload and transcribe audio files.", path: "/audio-transcription" },
  { key: "team.workspace", group: "Workspace", label: "Sheets", description: "Open shared Google Sheets and work in one place.", path: "/workspace" },
  { key: "pawcare.portal", group: "Pawcare", label: "Pawcare", description: "Open the Supertails Pawcare portal inside Bark.", path: "/pawcare/portal" },
  { key: "pawcare.vetpms", group: "Pawcare", label: "VETPMS", description: "Use the VETPMS clinic practice management system inside Bark.", path: "/pawcare/vetpms" },
  { key: "pawcare.booking", group: "Pawcare", label: "Booking", description: "Pawcare customer booking flow.", path: "/pawcare/booking" },
  { key: "pawcare.appointments", group: "Pawcare", label: "Appointments", description: "Pawcare appointment management.", path: "/pawcare/appointments" },
  { key: "pawcare.quotes", group: "Pawcare", label: "Quote generator", description: "Create and manage service estimates.", path: "/pawcare/quotes" },
  { key: "pawcare.slot-finder", group: "Pawcare", label: "Slot Finder", description: "Find available clinic appointment times by service and date.", path: "/pawcare/slot-finder" },
  { key: "pawcare.chat", group: "Pawcare", label: "Clinic Chat", description: "Clinic team conversations.", path: "/pawcare/chat" },
  { key: "pawcare.pharmacy", group: "Pawcare", label: "Pharmacy", description: "Pharmacy operations.", path: "/pawcare/pharmacy" },
  { key: "pawcare.diagnostics", group: "Pawcare", label: "Diagnostics", description: "Diagnostic services and results.", path: "/pawcare/diagnostics" },
] as const;

export type AppModuleKey = (typeof APP_MODULES)[number]["key"];
export type AppModuleGroup = (typeof APP_MODULES)[number]["group"];

export function isAppModuleKey(key: string): key is AppModuleKey {
  return APP_MODULES.some((module) => module.key === key);
}
