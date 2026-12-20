import { describe, expect, it } from "vitest";
import { parseWorkspaceSheetLink, workspaceSheetUrl } from "../server/services/workspace-sheet-link.js";

const id = "1rf9G4Nx74hJrKLmpI-SiYE8juJAeULZ1BM2wfaJJKA0";

describe("parseWorkspaceSheetLink", () => {
  it("extracts the spreadsheet and tab from an edit link", () => {
    expect(parseWorkspaceSheetLink(`https://docs.google.com/spreadsheets/d/${id}/edit?gid=12345#gid=12345`)).toEqual({ spreadsheetId: id, sheetGid: 12345 });
  });

  it("supports links with the tab ID in the fragment and defaults to the first tab", () => {
    expect(parseWorkspaceSheetLink(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=7`)).toEqual({ spreadsheetId: id, sheetGid: 7 });
    expect(parseWorkspaceSheetLink(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing`)).toEqual({ spreadsheetId: id, sheetGid: 0 });
  });

  it("rejects non-Sheets hosts, malformed IDs, and invalid tab IDs", () => {
    expect(parseWorkspaceSheetLink(`https://example.com/spreadsheets/d/${id}/edit`)).toBeNull();
    expect(parseWorkspaceSheetLink("https://docs.google.com/spreadsheets/d/short/edit")).toBeNull();
    expect(parseWorkspaceSheetLink(`https://docs.google.com/spreadsheets/d/${id}/edit?gid=invalid`)).toBeNull();
  });
});

describe("workspaceSheetUrl", () => {
  it("builds a canonical Google Sheets edit URL for a selected tab", () => {
    expect(workspaceSheetUrl(id, 42)).toBe(`https://docs.google.com/spreadsheets/d/${id}/edit?gid=42`);
  });
});
