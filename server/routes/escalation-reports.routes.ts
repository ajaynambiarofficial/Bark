import { desc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { escalationSheetOutbox, teamEmailMailbox } from "../db/schema.js";
import { requirePermission } from "../middleware/auth.js";
import { ApiError } from "../lib/errors.js";
import { parseQuery } from "../lib/validation.js";
import { createAuthorizationUrl, storeOAuthState } from "../services/gmail-api.service.js";
import { escalationSheetTabs, pendingEscalationSheetCount, queueAllEscalationSheetRows, readEscalationSheetRows, wakeEscalationSheetSync } from "../services/escalation-sheet-sync.service.js";
import type { AuthPrincipal } from "../auth/types.js";

const router = Router();
const daysSchema = z.object({ days: z.enum(["30", "90", "365", "all"]).default("90") });

function issueLabel(row: string[]) {
  return row[3] || "Escalation";
}

function areaLabel(value: string) {
  const labels: Record<string, string> = { ticket: "On Clinic Sales", clinicsales: "On Clinic Sales", clinicops: "On Clinic Ops" };
  return labels[value.toLowerCase()] ?? (value || "Unspecified");
}

function canViewRow(row: string[], actor: AuthPrincipal) {
  if (actor.permissions.has("escalations:manage:any")) return true;
  const reporterId = row[17] ?? "";
  const ownerId = row[20] ?? "";
  const clinicId = row[15] ?? "";
  if (reporterId === actor.userId || ownerId === actor.userId || (clinicId && actor.clinicIds.includes(clinicId))) return true;
  return (actor.permissions.has("escalations:assign") || actor.permissions.has("dashboard:view:team"))
    && [row[21], row[22]].includes(actor.department);
}

function countBy(rows: string[][], key: (row: string[]) => string) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const label = key(row) || "Unspecified";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

router.get("/sheets/status", requirePermission("escalations:view"), async (request, response) => {
  const [mailbox] = await db.select({ connectedEmail: teamEmailMailbox.connectedEmail, sheetsEnabled: teamEmailMailbox.sheetsEnabled, encryptedRefreshToken: teamEmailMailbox.encryptedRefreshToken })
    .from(teamEmailMailbox).limit(1);
  const pending = await pendingEscalationSheetCount();
  const latestFailure = await db.select({ lastError: escalationSheetOutbox.lastError, updatedAt: escalationSheetOutbox.updatedAt })
    .from(escalationSheetOutbox).where(eq(escalationSheetOutbox.status, "pending")).orderBy(desc(escalationSheetOutbox.updatedAt)).limit(1);
  const canManage = request.auth!.permissions.has("admin:users");
  response.json({ data: {
    configured: Boolean(env.issueTrackerSpreadsheetId && env.googleMailConfigured),
    connectedEmail: mailbox?.encryptedRefreshToken ? mailbox.connectedEmail : null,
    sheetsAuthorized: Boolean(mailbox?.encryptedRefreshToken && mailbox.sheetsEnabled),
    ready: Boolean(env.issueTrackerSpreadsheetId && env.googleMailConfigured && mailbox?.encryptedRefreshToken && mailbox.sheetsEnabled),
    canManage,
    spreadsheetUrl: canManage && env.issueTrackerSpreadsheetId ? `https://docs.google.com/spreadsheets/d/${env.issueTrackerSpreadsheetId}/edit` : null,
    tabs: escalationSheetTabs,
    pending,
    latestFailure: canManage ? latestFailure[0]?.lastError ?? null : null,
  } });
});

router.post("/sheets/connect", requirePermission("admin:users"), async (_request, response) => {
  if (!env.googleMailConfigured || !env.issueTrackerSpreadsheetId) throw new ApiError(503, "SHEETS_OAUTH_NOT_CONFIGURED", "Configure Google OAuth, token encryption, and the issue tracker spreadsheet before connecting.");
  const state = `${crypto.randomUUID()}.issue-sheet`;
  await storeOAuthState(state);
  response.json({ data: { authorizationUrl: createAuthorizationUrl(state) } });
});

router.post("/sheets/sync", requirePermission("admin:users"), async (_request, response) => {
  const added = await queueAllEscalationSheetRows();
  await db.update(escalationSheetOutbox).set({ nextAttemptAt: new Date(), updatedAt: new Date() }).where(eq(escalationSheetOutbox.status, "pending"));
  const pending = await pendingEscalationSheetCount();
  wakeEscalationSheetSync();
  response.json({ data: { queued: pending, added } });
});

router.get("/analytics", requirePermission("escalations:view"), async (request, response) => {
  const input = parseQuery(request, daysSchema);
  const actor = request.auth!;
  const raw = await readEscalationSheetRows();
  const allRows = [...raw.escalationsRows, ...raw.featureRows, ...raw.bugRows]
    .filter((row) => row.length > 0 && Boolean(row[0]) && !row[34])
    .filter((row) => canViewRow(row, actor));
  const cutoff = input.days === "all" ? null : new Date(Date.now() - Number(input.days) * 86_400_000);
  const rows = cutoff ? allRows.filter((row) => { const created = new Date(row[27] ?? ""); return Number.isFinite(created.getTime()) && created >= cutoff; }) : allRows;
  const resolved = rows.filter((row) => ["resolved", "closed"].includes((row[25] ?? "").toLowerCase()));
  const active = rows.filter((row) => !["resolved", "closed"].includes((row[25] ?? "").toLowerCase()));
  const resolutionHours = resolved.map((row) => (Date.parse(row[29] ?? "") - Date.parse(row[27] ?? "")) / 3_600_000).filter((hours) => Number.isFinite(hours) && hours >= 0);
  const monthly = new Map<string, { created: number; resolved: number }>();
  const monthNames = new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit", timeZone: "Asia/Kolkata" });
  const monthKey = (value: string) => { const date = new Date(value); return Number.isFinite(date.getTime()) ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}` : ""; };
  for (const row of rows) {
    const createdMonth = monthKey(row[27] ?? "");
    if (createdMonth) {
      const totals = monthly.get(createdMonth) ?? { created: 0, resolved: 0 };
      totals.created += 1;
      monthly.set(createdMonth, totals);
    }
    const resolvedMonth = row[29] ? monthKey(row[29]) : "";
    if (resolvedMonth) {
      const totals = monthly.get(resolvedMonth) ?? { created: 0, resolved: 0 };
      totals.resolved += 1;
      monthly.set(resolvedMonth, totals);
    }
  }
  const months = [...monthly].sort(([a], [b]) => a.localeCompare(b)).slice(-6).map(([key, values]) => ({ label: monthNames.format(new Date(`${key}-01T12:00:00+05:30`)), ...values }));
  const byType = countBy(rows, issueLabel);
  const clinicEscalations = rows.filter((row) => (row[3] ?? "").toLowerCase() === "escalation" && ["clinicsales", "clinicops", "ticket"].includes((row[7] ?? "").toLowerCase()));
  const clinicAreaCounts = countBy(clinicEscalations, (row) => areaLabel(row[7] ?? ""));
  const byArea = ["On Clinic Sales", "On Clinic Ops"].map((label) => ({ label, value: clinicAreaCounts.find((area) => area.label === label)?.value ?? 0 }));
  const byStatus = countBy(rows, (row) => row[25] ?? "Unspecified");
  const byPriority = countBy(rows, (row) => row[24] ?? "Unspecified");
  const byClinic = countBy(rows.filter((row) => row[14]), (row) => row[14] ?? "").slice(0, 8);
  const byEnvironment = countBy(rows, (row) => row[1] ?? "Unspecified");
  response.json({ data: {
    days: input.days, total: rows.length, resolved: resolved.length, open: active.length,
    resolutionRate: rows.length ? Math.round(resolved.length / rows.length * 100) : 0,
    averageResolutionHours: resolutionHours.length ? Math.round(resolutionHours.reduce((total, hours) => total + hours, 0) / resolutionHours.length) : null,
    byType, byArea, byStatus, byPriority, byClinic, byEnvironment, months,
    pendingSheetUpdates: await pendingEscalationSheetCount(),
  } });
});

export { router as escalationReportsRouter };
