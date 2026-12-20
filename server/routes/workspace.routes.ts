import { asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import { workspaceSheets } from "../db/schema.js";
import { roleCanAccessWorkspace } from "../auth/workspace-access.js";
import { ApiError } from "../lib/errors.js";
import type { RequestHandler } from "express";
import { parseWorkspaceSheetLink, workspaceSheetUrl } from "../services/workspace-sheet-link.js";

const router = Router();
const sheetInput = z.object({ name: z.string().trim().min(2).max(120), url: z.string().trim().url().max(1000) });
const sheetId = z.string().uuid();
function requireWorkspaceAccess(permission: "view" | "manage"): RequestHandler {
  return (request, _response, next) => {
    const principal = request.auth;
    if (!principal) return next(new ApiError(401, "AUTH_REQUIRED", "Sign in is required."));
    const roleAllowsAccess = roleCanAccessWorkspace(principal.roleKey, permission);
    if (!principal.permissions.has(`workspace:${permission}`) && !roleAllowsAccess) {
      return next(new ApiError(403, "PERMISSION_DENIED", "You do not have permission to perform this action."));
    }
    next();
  };
}

function responseRow(row: typeof workspaceSheets.$inferSelect) {
  const sheetUrl = workspaceSheetUrl(row.spreadsheetId, row.sheetGid);
  return { id: row.id, name: row.name, spreadsheetId: row.spreadsheetId, sheetGid: row.sheetGid, sheetUrl, embedUrl: `${sheetUrl}&rm=minimal`, createdAt: row.createdAt, updatedAt: row.updatedAt };
}

function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

function getInput(body: unknown) {
  const input = sheetInput.parse(body);
  const link = parseWorkspaceSheetLink(input.url);
  if (!link) throw new ApiError(400, "INVALID_SHEET_LINK", "Enter a valid Google Sheets link.");
  return { name: input.name, ...link };
}

router.get("/sheets", requireWorkspaceAccess("view"), async (_request, response) => {
  const rows = await db.select().from(workspaceSheets).where(eq(workspaceSheets.active, true)).orderBy(asc(workspaceSheets.name));
  response.json({ data: rows.map(responseRow) });
});

router.post("/sheets", requireWorkspaceAccess("manage"), async (request, response) => {
  const input = getInput(request.body);
  try {
    const [row] = await db.insert(workspaceSheets).values({ ...input, createdBy: request.auth!.userId, updatedBy: request.auth!.userId }).returning();
    if (!row) throw new ApiError(500, "WORKSPACE_SHEET_CREATE_FAILED", "The sheet section could not be created.");
    response.status(201).json({ data: responseRow(row) });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ApiError(409, "WORKSPACE_SHEET_EXISTS", "A section with this name or sheet tab is already in Workspace.");
    throw error;
  }
});

router.put("/sheets/:id", requireWorkspaceAccess("manage"), async (request, response) => {
  const id = sheetId.parse(request.params.id);
  const input = getInput(request.body);
  try {
    const [row] = await db.update(workspaceSheets).set({ ...input, updatedBy: request.auth!.userId, updatedAt: new Date() })
      .where(eq(workspaceSheets.id, id)).returning();
    if (!row) throw new ApiError(404, "WORKSPACE_SHEET_NOT_FOUND", "This Workspace section was not found.");
    response.json({ data: responseRow(row) });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ApiError(409, "WORKSPACE_SHEET_EXISTS", "A section with this name or sheet tab is already in Workspace.");
    throw error;
  }
});

router.delete("/sheets/:id", requireWorkspaceAccess("manage"), async (request, response) => {
  const id = sheetId.parse(request.params.id);
  const [row] = await db.update(workspaceSheets).set({ active: false, updatedBy: request.auth!.userId, updatedAt: new Date() })
    .where(eq(workspaceSheets.id, id)).returning({ id: workspaceSheets.id });
  if (!row) throw new ApiError(404, "WORKSPACE_SHEET_NOT_FOUND", "This Workspace section was not found.");
  response.json({ data: { id: row.id, removed: true } });
});

export { router as workspaceRouter };
