import { and, asc, count, desc, eq, isNotNull, lte, notInArray } from "drizzle-orm";
import { aliasedTable } from "drizzle-orm";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { clinics, escalationActivity, escalationSheetOutbox, escalations, users } from "../db/schema.js";
import { logger } from "../lib/logger.js";
import { getGoogleSheetsAccessToken } from "./gmail-api.service.js";

const SHEET_ID = env.issueTrackerSpreadsheetId;
const source = env.issueTrackerSource;
const issueTabs = ["Escalations Only", "Pawcare", "Clinic", "Ameyo", "Nugget", "Ticketing", "Feature Requests", "Bugs", "Activity History"] as const;
const running = { value: false };

type SheetIssue = {
  id: string;
  reference: string;
  issueType: string;
  referenceType: string;
  title: string;
  description: string;
  category: string;
  module: string | null;
  channel: string | null;
  service: string | null;
  issueSubtype: string;
  customIssue: string | null;
  linkedTicketId: string | null;
  clinicId: string | null;
  reporterId: string;
  ownerId: string;
  originatingDepartment: string;
  responsibleDepartment: string;
  assignedTeam: string;
  tier: number;
  priority: string;
  status: string;
  appointmentId: string | null;
  attachmentMetadata: Array<{ name: string }>;
  slaDueAt: Date;
  resolvedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  reporterName: string;
  reporterDepartment: string;
  ownerName: string;
  ownerDepartment: string;
  clinicName: string | null;
  latestActivity: string | null;
  lastChangedBy: string | null;
  lastChangeReason: string | null;
};

type SheetActivity = {
  id: string;
  actorId: string;
  action: string;
  previousValue: unknown;
  newValue: unknown;
  reason: string | null;
  createdAt: Date;
  actorName: string;
};

function issueTab(issueType: string, subtype: string) {
  if (issueType === "escalation") return "Escalations Only";
  return subtype.toLowerCase().includes("feature") ? "Feature Requests" : "Bugs";
}

function escalationAreaTab(category: string) {
  const tabs: Record<string, string> = {
    pawcare: "Pawcare",
    clinicsales: "Clinic",
    clinicops: "Clinic",
    ameyo: "Ameyo",
    nugget: "Nugget",
    ticket: "Ticketing",
  };
  return tabs[category.toLowerCase()] ?? "Clinic";
}

function compositeId(id: string) {
  return `${source}:${id}`;
}

function jsonText(value: unknown) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  try { return JSON.stringify(value); } catch { return String(value); }
}

function safeDescription(value: string) {
  return value.replace(/\b\d{10}\b/g, "••••••••••");
}

function slaState(issue: SheetIssue) {
  if (issue.resolvedAt) return issue.resolvedAt <= issue.slaDueAt ? "Met" : "Breached";
  if (issue.status === "Closed") return "Closed";
  return issue.slaDueAt < new Date() ? "Breached" : "Open";
}

async function sheetsRequest(path: string, token: string, init?: RequestInit) {
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init?.headers },
    signal: AbortSignal.timeout(25_000),
  });
  const body = await response.json().catch(() => null) as { error?: { message?: string }; values?: unknown[][] } | null;
  if (!response.ok) throw new Error(body?.error?.message ?? `Google Sheets returned HTTP ${response.status}.`);
  return body;
}

function encodedRange(range: string) {
  return encodeURIComponent(range).replace(/%21/g, "!");
}

async function readRows(range: string, token: string) {
  const result = await sheetsRequest(`/values/${encodedRange(range)}?majorDimension=ROWS`, token);
  return (result?.values ?? []).map((row) => row.map((value) => value == null ? "" : String(value)));
}

async function findRow(tab: string, id: string, token: string) {
  const values = await readRows(`'${tab}'!A:A`, token);
  const index = values.findIndex((row) => row[0] === id);
  return index < 0 ? null : index + 1;
}

async function appendRow(tab: string, row: string[], token: string) {
  await sheetsRequest(`/values/${encodedRange(`'${tab}'!A:AL`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, token, {
    method: "POST",
    body: JSON.stringify({ majorDimension: "ROWS", values: [row] }),
  });
}

async function updateRow(tab: string, rowNumber: number, row: string[], token: string) {
  await sheetsRequest(`/values/${encodedRange(`'${tab}'!A${rowNumber}:AL${rowNumber}`)}?valueInputOption=RAW`, token, {
    method: "PUT",
    body: JSON.stringify({ majorDimension: "ROWS", values: [row] }),
  });
}

function issueValues(issue: SheetIssue) {
  return [
    compositeId(issue.id), source, issue.reference, issue.issueType === "escalation" ? "Escalation" : issueTab(issue.issueType, issue.issueSubtype) === "Feature Requests" ? "Feature Request" : "Bug",
    issue.referenceType, issue.title, safeDescription(issue.description), issue.category, issue.module ?? "", issue.channel ?? "", issue.service ?? "", issue.issueSubtype, issue.customIssue ?? "", issue.linkedTicketId ?? "",
    issue.clinicName ?? "", issue.clinicId ?? "", issue.reporterName, issue.reporterId, issue.reporterDepartment, issue.ownerName, issue.ownerId,
    issue.ownerDepartment, issue.originatingDepartment, issue.assignedTeam, issue.priority, issue.status, String(issue.tier), issue.createdAt.toISOString(), issue.updatedAt.toISOString(),
    issue.resolvedAt?.toISOString() ?? "", issue.slaDueAt.toISOString(), slaState(issue), issue.appointmentId ?? "", issue.attachmentMetadata.map((item) => item.name).join("; "),
    issue.deletedAt?.toISOString() ?? "", issue.latestActivity ?? "", issue.lastChangedBy ?? "", issue.lastChangeReason ?? "",
  ];
}

async function loadIssue(id: string): Promise<SheetIssue | null> {
  const reporter = aliasedTable(users, "sheet_issue_reporter");
  const owner = aliasedTable(users, "sheet_issue_owner");
  const [row] = await db.select({
    issue: escalations,
    reporterName: reporter.displayName,
    reporterDepartment: reporter.department,
    ownerName: owner.displayName,
    ownerDepartment: owner.department,
    clinicName: clinics.name,
  }).from(escalations)
    .innerJoin(reporter, eq(escalations.reporterId, reporter.id))
    .innerJoin(owner, eq(escalations.ownerId, owner.id))
    .leftJoin(clinics, eq(escalations.clinicId, clinics.id))
    .where(eq(escalations.id, id)).limit(1);
  if (!row) return null;
  const [last] = await db.select({ event: escalationActivity, actorName: users.displayName })
    .from(escalationActivity).innerJoin(users, eq(escalationActivity.actorId, users.id))
    .where(eq(escalationActivity.escalationId, id)).orderBy(desc(escalationActivity.createdAt)).limit(1);
  const record = row.issue;
  return {
    ...record,
    reporterName: row.reporterName,
    reporterDepartment: row.reporterDepartment,
    ownerName: row.ownerName,
    ownerDepartment: row.ownerDepartment,
    clinicName: row.clinicName,
    latestActivity: last?.event.action ?? null,
    lastChangedBy: last?.actorName ?? null,
    lastChangeReason: last?.event.reason ?? null,
  };
}

async function loadActivity(activityId: string): Promise<{ activity: SheetActivity; issue: SheetIssue } | null> {
  const actor = aliasedTable(users, "sheet_activity_actor");
  const [row] = await db.select({ event: escalationActivity, actorName: actor.displayName })
    .from(escalationActivity).innerJoin(actor, eq(escalationActivity.actorId, actor.id))
    .where(eq(escalationActivity.id, activityId)).limit(1);
  if (!row) return null;
  const issue = await loadIssue(row.event.escalationId);
  if (!issue) return null;
  return { issue, activity: { ...row.event, actorName: row.actorName } };
}

async function upsertIssue(issue: SheetIssue, token: string) {
  const id = compositeId(issue.id);
  const row = issueValues(issue);
  const tabs = issue.issueType === "escalation"
    ? [issueTab(issue.issueType, issue.issueSubtype), escalationAreaTab(issue.category)]
    : [issueTab(issue.issueType, issue.issueSubtype)];
  for (const tab of tabs) {
    const rowNumber = await findRow(tab, id, token);
    if (rowNumber) await updateRow(tab, rowNumber, row, token);
    else await appendRow(tab, row, token);
  }
}

async function appendActivity(issue: SheetIssue, activity: SheetActivity, token: string) {
  const activityId = compositeId(activity.id);
  const existing = await readRows("'Activity History'!A:A", token);
  if (existing.some((row) => row[0] === activityId)) return;
  const row = [
    activityId, source, compositeId(issue.id), issue.reference,
    issue.issueType === "escalation" ? "Escalation" : issueTab(issue.issueType, issue.issueSubtype) === "Feature Requests" ? "Feature Request" : "Bug",
    activity.action, activity.actorName, compositeId(activity.actorId), activity.createdAt.toISOString(), jsonText(activity.previousValue), jsonText(activity.newValue), activity.reason ?? "",
  ];
  await sheetsRequest(`/values/${encodedRange("'Activity History'!A:L")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, token, {
    method: "POST", body: JSON.stringify({ majorDimension: "ROWS", values: [row] }),
  });
}

async function processOne(job: typeof escalationSheetOutbox.$inferSelect, token: string) {
  const history = job.activityId ? await loadActivity(job.activityId) : null;
  const issue = history?.issue ?? await loadIssue(job.escalationId);
  if (!issue) return;
  await upsertIssue(issue, token);
  if (history) await appendActivity(issue, history.activity, token);
}

export async function queueAllEscalationSheetRows() {
  const known = await db.select({ activityId: escalationSheetOutbox.activityId }).from(escalationSheetOutbox).where(isNotNull(escalationSheetOutbox.activityId));
  const knownIds = known.flatMap((row) => row.activityId ? [row.activityId] : []);
  const activities = knownIds.length
    ? await db.select({ id: escalationActivity.id, escalationId: escalationActivity.escalationId }).from(escalationActivity).where(notInArray(escalationActivity.id, knownIds))
    : await db.select({ id: escalationActivity.id, escalationId: escalationActivity.escalationId }).from(escalationActivity);
  const issuesWithActivity = new Set((await db.select({ escalationId: escalationActivity.escalationId }).from(escalationActivity)).map((row) => row.escalationId));
  if (activities.length) {
    await db.insert(escalationSheetOutbox).values(activities.map((event) => ({ escalationId: event.escalationId, activityId: event.id }))).onConflictDoNothing();
  }
  const allIssues = await db.select({ id: escalations.id }).from(escalations);
  const issuesWithoutActivity = allIssues.filter((issue) => !issuesWithActivity.has(issue.id));
  if (issuesWithoutActivity.length) await db.insert(escalationSheetOutbox).values(issuesWithoutActivity.map((issue) => ({ escalationId: issue.id }))).onConflictDoNothing();
  return activities.length + issuesWithoutActivity.length;
}

export async function pendingEscalationSheetCount() {
  const [result] = await db.select({ value: count() }).from(escalationSheetOutbox).where(eq(escalationSheetOutbox.status, "pending"));
  return result?.value ?? 0;
}

export function wakeEscalationSheetSync() {
  void processPendingEscalationSheetRows();
}

export async function processPendingEscalationSheetRows() {
  if (running.value || !SHEET_ID) return;
  running.value = true;
  try {
    let token: string;
    try { token = await getGoogleSheetsAccessToken(); } catch { return; }
    const now = new Date();
    const jobs = await db.select().from(escalationSheetOutbox)
      .where(and(eq(escalationSheetOutbox.status, "pending"), lte(escalationSheetOutbox.nextAttemptAt, now)))
      .orderBy(asc(escalationSheetOutbox.createdAt)).limit(25);
    for (const job of jobs) {
      try {
        await processOne(job, token);
        await db.update(escalationSheetOutbox).set({ status: "synced", syncedAt: new Date(), lastError: null, updatedAt: new Date() }).where(eq(escalationSheetOutbox.id, job.id));
      } catch (error) {
        const attempts = job.attempts + 1;
        const retryMinutes = Math.min(60, 2 ** Math.min(attempts, 6));
        const message = error instanceof Error ? error.message.slice(0, 1000) : "Unknown Sheets sync failure.";
        await db.update(escalationSheetOutbox).set({ attempts, nextAttemptAt: new Date(Date.now() + retryMinutes * 60_000), lastError: message, updatedAt: new Date() }).where(eq(escalationSheetOutbox.id, job.id));
        logger.warn({ outboxId: job.id, attempts, message }, "Escalation Google Sheets sync will retry");
      }
    }
  } catch (error) {
    logger.error({ error }, "Escalation Google Sheets sync worker failed");
  } finally {
    running.value = false;
  }
}

export async function readEscalationSheetRows() {
  const token = await getGoogleSheetsAccessToken();
  const [escalationsRows, featureRows, bugRows] = await Promise.all([
    readRows("'Escalations Only'!A2:AL", token),
    readRows("'Feature Requests'!A2:AL", token),
    readRows("'Bugs'!A2:AL", token),
  ]);
  return { escalationsRows, featureRows, bugRows };
}

export const escalationSheetTabs = issueTabs;
