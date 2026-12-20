export interface ParsedWorkspaceSheetLink {
  spreadsheetId: string;
  sheetGid: number;
}

export function parseWorkspaceSheetLink(raw: string): ParsedWorkspaceSheetLink | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "docs.google.com" || url.username || url.password) return null;
  const match = url.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]{20,128})(?:\/|$)/);
  if (!match?.[1]) return null;
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ""));
  const rawGid = url.searchParams.get("gid") ?? fragment.get("gid") ?? "0";
  if (!/^\d{1,12}$/.test(rawGid)) return null;
  const sheetGid = Number(rawGid);
  if (!Number.isSafeInteger(sheetGid)) return null;
  return { spreadsheetId: match[1], sheetGid };
}

export function workspaceSheetUrl(spreadsheetId: string, sheetGid: number): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit?gid=${sheetGid}`;
}
