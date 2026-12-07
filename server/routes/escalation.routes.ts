import { raw, Router } from "express";
import { aliasedTable, and, asc, desc, eq, gt, ilike, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { assignmentRules, clinics, escalationActivity, escalationComments, escalationOwnershipHistory, escalationSheetOutbox, escalations, notifications, roles, slaPolicies, users } from "../db/schema.js";
import { escalationStatuses, canTransitionEscalation, requiredPermissionForTier, type EscalationStatus } from "../domain/escalation-policy.js";
import { requirePermission } from "../middleware/auth.js";
import { ApiError } from "../lib/errors.js";
import { ESCALATION_ATTACHMENT_TYPES, MAX_ATTACHMENT_BYTES, PHOTO_TYPES, safeAttachmentName, validateAttachmentBytes } from "../lib/attachment-utils.js";
import { parseBody, parseQuery } from "../lib/validation.js";
import { appendAudit } from "../services/audit.service.js";
import { sendEscalationUpdateEmail } from "../services/escalation-email.service.js";
import { wakeEscalationSheetSync } from "../services/escalation-sheet-sync.service.js";
import { deleteDriveAttachment, downloadDriveAttachment, uploadDriveAttachment } from "../services/google-drive.service.js";
import { mailboxStatus } from "../services/gmail-api.service.js";
import type { AuthPrincipal } from "../auth/types.js";

const router = Router();
const ownerUsers = aliasedTable(users, "escalation_owner");
const reporterRoles = aliasedTable(roles, "escalation_reporter_role");
const ownerRoles = aliasedTable(roles, "escalation_owner_role");
const uuid = z.string().uuid();
const rawAttachmentBody = raw({ type: () => true, limit: MAX_ATTACHMENT_BYTES });
const categories = ["pawcare", "nugget", "ameyo", "ticket", "clinicsales", "clinicops"] as const;
const listSchema = z.object({ search: z.string().trim().max(120).optional(), status: z.enum(escalationStatuses).optional(), category: z.enum(categories).optional(), tier: z.coerce.number().int().min(1).max(3).optional(), clinicId: uuid.optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional(), limit: z.coerce.number().int().min(1).max(1000).default(30), offset: z.coerce.number().int().min(0).default(0) });
const createSchema = z.object({
  issueType: z.enum(["standard", "escalation"]), referenceType: z.enum(["customer", "internal"]), title: z.string().trim().min(3).max(220), description: z.string().trim().min(10).max(10_000), category: z.enum(categories),
  issueSubtype: z.string().trim().min(2).max(180), customIssue: z.string().trim().max(1000).optional(), module: z.string().trim().max(100).optional(), channel: z.string().trim().max(100).optional(), service: z.string().trim().max(160).optional(),
  linkedTicketId: z.string().trim().max(80).optional(), customerPhone: z.string().trim().regex(/^\d{10}$/).optional(), appointmentId: z.string().trim().max(80).optional(), clinicId: uuid.optional(),
  attachments: z.array(z.object({ id: uuid, name: z.string().trim().min(1).max(255), size: z.number().int().min(1).max(MAX_ATTACHMENT_BYTES), type: z.enum(["image/png", "image/jpeg", "image/webp", "application/pdf", "text/plain"]) })).max(10).default([]),
}).superRefine((input, context) => {
  if (input.category === "clinicsales" && input.issueSubtype === "Others" && !input.customIssue?.trim()) {
    context.addIssue({ code: "custom", path: ["customIssue"], message: "Describe the issue that is not listed." });
  }
});
const statusSchema = z.object({ status: z.enum(escalationStatuses), reason: z.string().trim().max(2000).optional() });
const assignSchema = z.object({ ownerId: uuid, reason: z.string().trim().min(3).max(1000) });
const tierSchema = z.object({ tier: z.number().int().min(2).max(3), reason: z.string().trim().min(3).max(1000) });
const commentSchema = z.object({ body: z.string().trim().max(5000).default(""), visibility: z.enum(["internal", "shared"]).default("internal"), attachments: z.array(z.object({ id: uuid, name: z.string().trim().min(1).max(255), size: z.number().int().min(1).max(MAX_ATTACHMENT_BYTES), type: z.enum(["image/png", "image/jpeg", "image/webp"]) })).max(5).default([]) }).superRefine((input, context) => {
  if (!input.body.trim() && !input.attachments.length) context.addIssue({ code: "custom", path: ["body"], message: "Write a comment or attach an image." });
});

function reference() {
  return `ESC-${new Date().getUTCFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

function maskPhone(phone?: string) {
  return phone ? `${phone.slice(0, 2)}••••••${phone.slice(-2)}` : null;
}

async function requireAccess(id: string, actor: AuthPrincipal) {
  if (!actor.permissions.has("escalations:view")) throw new ApiError(403, "ESCALATION_ACCESS_DENIED", "The Escalations module is not enabled for your account.");
  const [record] = await db.select().from(escalations).where(and(eq(escalations.id, id), isNull(escalations.deletedAt))).limit(1);
  if (!record) throw new ApiError(404, "ESCALATION_NOT_FOUND", "The escalation was not found.");
  return record;
}

async function getPeople(ids: string[]) {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return new Map<string, { id: string; displayName: string; email: string; role: string; roleLabel: string; department: string; assignment: string }>();
  const records = await db.select({ id: users.id, displayName: users.displayName, email: users.email, role: roles.key, roleLabel: roles.name, department: users.department, assignment: users.assignment })
    .from(users).innerJoin(roles, eq(users.roleId, roles.id)).where(inArray(users.id, uniqueIds));
  return new Map(records.map((person) => [person.id, person]));
}

router.get("/", requirePermission("escalations:view"), async (request, response) => {
  const input = parseQuery(request, listSchema);
  const conditions = [isNull(escalations.deletedAt), ...(input.status ? [eq(escalations.status, input.status)] : []), ...(input.category ? [eq(escalations.category, input.category)] : []), ...(input.tier ? [eq(escalations.tier, input.tier)] : []), ...(input.clinicId ? [eq(escalations.clinicId, input.clinicId)] : []), ...(input.from ? [gt(escalations.createdAt, input.from)] : []), ...(input.to ? [lt(escalations.createdAt, input.to)] : []), ...(input.search ? [or(ilike(escalations.reference, `%${input.search}%`), ilike(escalations.title, `%${input.search}%`), ilike(escalations.linkedTicketId, `%${input.search}%`))!] : [])];
  const records = await db.select({
    escalation: escalations,
    reporter: { id: users.id, displayName: users.displayName, email: users.email, role: reporterRoles.key, roleLabel: reporterRoles.name, department: users.department, assignment: users.assignment },
    owner: { id: ownerUsers.id, displayName: ownerUsers.displayName, email: ownerUsers.email, role: ownerRoles.key, roleLabel: ownerRoles.name, department: ownerUsers.department, assignment: ownerUsers.assignment },
    clinic: { id: clinics.id, name: clinics.name },
  }).from(escalations)
    .innerJoin(users, eq(escalations.reporterId, users.id)).innerJoin(reporterRoles, eq(users.roleId, reporterRoles.id))
    .innerJoin(ownerUsers, eq(escalations.ownerId, ownerUsers.id)).innerJoin(ownerRoles, eq(ownerUsers.roleId, ownerRoles.id))
    .leftJoin(clinics, eq(escalations.clinicId, clinics.id))
    .where(and(...conditions)).orderBy(desc(escalations.updatedAt)).limit(input.limit).offset(input.offset);
  response.json({ data: records, meta: { limit: input.limit, offset: input.offset, returned: records.length } });
});

router.post("/", requirePermission("escalations:create"), async (request, response) => {
  const input = parseBody(request, createSchema);
  const actor = request.auth!;
  if (input.clinicId && !actor.permissions.has("escalations:manage:any") && actor.clinicIds.length && !actor.clinicIds.includes(input.clinicId)) throw new ApiError(403, "CLINIC_ACCESS_DENIED", "You cannot create escalations for this clinic.");

  const [policy] = await db.select().from(slaPolicies).where(and(eq(slaPolicies.active, true), eq(slaPolicies.issueType, input.issueType), or(eq(slaPolicies.category, input.category), isNull(slaPolicies.category)))).orderBy(asc(slaPolicies.targetMinutes)).limit(1);
  if (!policy) throw new ApiError(422, "SLA_POLICY_MISSING", "No active SLA policy is configured for this issue.");
  const clinicRuleScope = input.clinicId ? or(eq(assignmentRules.clinicId, input.clinicId), isNull(assignmentRules.clinicId))! : isNull(assignmentRules.clinicId);
  const [categoryRule] = await db.select().from(assignmentRules).where(and(eq(assignmentRules.active, true), eq(assignmentRules.category, input.category), clinicRuleScope)).orderBy(asc(assignmentRules.priority)).limit(1);
  const [salesFallbackRule] = !categoryRule && input.category === "clinicsales"
    ? await db.select().from(assignmentRules).where(and(eq(assignmentRules.active, true), eq(assignmentRules.category, "ticket"), clinicRuleScope)).orderBy(asc(assignmentRules.priority)).limit(1)
    : [];
  const rule = categoryRule ?? salesFallbackRule;
  if (!rule?.ownerId) throw new ApiError(422, "ASSIGNMENT_RULE_MISSING", "No accountable owner is configured for this category.");

  const [owner] = await db.select({ id: users.id, department: users.department }).from(users).where(and(eq(users.id, rule.ownerId), eq(users.accountStatus, "active"))).limit(1);
  if (!owner) throw new ApiError(422, "ASSIGNMENT_OWNER_UNAVAILABLE", "The configured escalation owner is unavailable.");
  const now = new Date();
  const created = await db.transaction(async (transaction) => {
    const [record] = await transaction.insert(escalations).values({
      reference: reference(), issueType: input.issueType, referenceType: input.referenceType, title: input.title, description: input.description, category: input.category, module: input.module ?? null, channel: input.channel ?? null, service: input.service ?? null,
      issueSubtype: input.issueSubtype, customIssue: input.customIssue ?? null, linkedTicketId: input.linkedTicketId?.toUpperCase() ?? null, customerPhone: input.customerPhone ?? null, customerPhoneMasked: maskPhone(input.customerPhone), appointmentId: input.appointmentId ?? null, attachmentMetadata: input.attachments.map((attachment) => ({ ...attachment })), clinicId: input.clinicId ?? null,
      reporterId: actor.userId, ownerId: owner.id, originatingDepartment: actor.department, responsibleDepartment: owner.department, assignedTeam: rule.team ?? owner.department, tier: 1, priority: policy.priority, status: "Assigned", slaPolicyId: policy.id, slaDueAt: new Date(now.getTime() + policy.targetMinutes * 60_000),
    }).returning();
    if (!record) throw new ApiError(500, "ESCALATION_CREATE_FAILED", "The escalation could not be created.");
    const events = await transaction.insert(escalationActivity).values([{ escalationId: record.id, actorId: actor.userId, action: "created", newValue: { status: record.status, priority: record.priority, tier: record.tier } }, { escalationId: record.id, actorId: actor.userId, action: "owner-assigned", newValue: { ownerId: owner.id }, reason: "Configured assignment rule" }]).returning({ id: escalationActivity.id });
    await transaction.insert(escalationSheetOutbox).values(events.map((event) => ({ escalationId: record.id, activityId: event.id })));
    await transaction.insert(escalationOwnershipHistory).values({ escalationId: record.id, ownerId: owner.id, assignedBy: actor.userId, reason: "Configured assignment rule" });
    await transaction.insert(notifications).values({ userId: owner.id, channel: "email", templateKey: "escalation.created", payload: { escalationId: record.id, reference: record.reference } });
    await appendAudit(transaction, { actor, action: "escalation.created", entityType: "escalation", entityId: record.id, newValue: { reference: record.reference, category: record.category, ownerId: owner.id, status: record.status, priority: record.priority, tier: record.tier }, requestId: request.requestId, ipAddress: request.ip });
    return record;
  });
  wakeEscalationSheetSync();
  void sendEscalationUpdateEmail(created.id, "New escalation raised");
  response.status(201).json({ data: created });
});

router.get("/owners", requirePermission("escalations:assign"), async (_request, response) => {
  const records = await db.select({ id: users.id, displayName: users.displayName, email: users.email, role: roles.key, roleLabel: roles.name, department: users.department, assignment: users.assignment })
    .from(users).innerJoin(roles, eq(users.roleId, roles.id)).where(eq(users.accountStatus, "active")).orderBy(asc(users.displayName));
  response.json({ data: records });
});

router.get("/attachments/status", requirePermission("escalations:create"), async (_request, response) => {
  const status = await mailboxStatus();
  response.json({ data: { ready: status.driveConfigured && status.driveAuthorized, configured: status.driveConfigured, authorized: status.driveAuthorized, connectedEmail: status.connectedEmail } });
});

router.post("/:id/attachments/:attachmentId", requirePermission("escalations:create"), rawAttachmentBody, async (request, response) => {
  const id = uuid.parse(request.params.id);
  const attachmentId = uuid.parse(request.params.attachmentId);
  const actor = request.auth!;
  const record = await requireAccess(id, actor);
  if (record.reporterId !== actor.userId && record.ownerId !== actor.userId && !actor.permissions.has("escalations:assign") && !actor.permissions.has("escalations:manage:any")) {
    throw new ApiError(403, "ATTACHMENT_UPLOAD_DENIED", "Only the reporter, owner, or an authorized lead can add attachments to this escalation.");
  }
  const metadata = record.attachmentMetadata.find((item) => item.id === attachmentId);
  const mimeType = (request.header("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const content = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
  validateAttachmentBytes(content, mimeType, ESCALATION_ATTACHMENT_TYPES);
  const name = safeAttachmentName(request.header("x-file-name"));
  if (metadata?.driveFileId) return response.json({ data: metadata });
  if (metadata && (name !== metadata.name || content.length !== metadata.size || mimeType !== metadata.type)) {
    throw new ApiError(400, "ATTACHMENT_METADATA_MISMATCH", "The selected file no longer matches the attachment details. Remove it and choose it again.");
  }
  if (!metadata && record.attachmentMetadata.length >= 10) throw new ApiError(400, "ATTACHMENT_LIMIT_REACHED", "An issue can have up to 10 attachments.");

  const drive = await mailboxStatus();
  if (!drive.driveConfigured) throw new ApiError(503, "DRIVE_NOT_CONFIGURED", "Google Drive storage is not configured. Contact a Bark administrator.");
  if (!drive.driveAuthorized) throw new ApiError(503, "DRIVE_NOT_CONNECTED", "The shared Google account has not granted Bark Drive access. An administrator must reconnect Google from Team Email.");
  let driveFile;
  try {
    driveFile = await uploadDriveAttachment({ id: attachmentId, name, mimeType, content });
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message.slice(0, 240) : "Unknown Google Drive error.";
    throw new ApiError(502, "DRIVE_UPLOAD_FAILED", `Google Drive could not save this attachment: ${detail}`);
  }
  const updatedMetadata = { ...(metadata ?? { id: attachmentId, name, size: content.length, type: mimeType }), driveFileId: driveFile.id };
  try {
    await db.transaction(async (transaction) => {
      await transaction.update(escalations).set({
        attachmentMetadata: sql`CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(${escalations.attachmentMetadata}) AS attachment(value) WHERE attachment.value->>'id' = ${attachmentId}) THEN (SELECT jsonb_agg(CASE WHEN attachment.value->>'id' = ${attachmentId} THEN attachment.value || jsonb_build_object('driveFileId', ${driveFile.id}) ELSE attachment.value END) FROM jsonb_array_elements(${escalations.attachmentMetadata}) AS attachment(value)) ELSE ${escalations.attachmentMetadata} || ${JSON.stringify([updatedMetadata])}::jsonb END`,
        updatedAt: new Date(),
      }).where(eq(escalations.id, id));
      await appendAudit(transaction, { actor, action: "escalation.attachment_uploaded", entityType: "escalation", entityId: id, newValue: { attachmentId, name, size: content.length, type: mimeType }, requestId: request.requestId, ipAddress: request.ip });
    });
  } catch (error) {
    try { await deleteDriveAttachment(driveFile.id); } catch { /* Keep the original database failure; Drive cleanup is best-effort. */ }
    throw error;
  }
  response.status(201).json({ data: updatedMetadata });
});

router.get("/:id/attachments/:attachmentId", requirePermission("escalations:view"), async (request, response) => {
  const id = uuid.parse(request.params.id);
  const attachmentId = uuid.parse(request.params.attachmentId);
  const record = await requireAccess(id, request.auth!);
  const attachment = record.attachmentMetadata.find((item) => item.id === attachmentId);
  if (!attachment) throw new ApiError(404, "ATTACHMENT_NOT_FOUND", "The attachment was not found on this escalation.");
  if (!attachment.driveFileId) throw new ApiError(404, "ATTACHMENT_FILE_MISSING", "This older escalation stores attachment details but no file content.");
  const file = await downloadDriveAttachment(attachment.driveFileId);
  const disposition = file.mimeType.startsWith("image/") ? "inline" : "attachment";
  response.setHeader("content-type", file.mimeType);
  response.setHeader("content-length", file.content.length);
  response.setHeader("content-disposition", `${disposition}; filename*=UTF-8''${encodeURIComponent(attachment.name)}`);
  response.setHeader("cache-control", "private, no-store");
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("content-security-policy", "default-src 'none'; sandbox");
  response.send(file.content);
});

router.post("/:id/comments/:commentId/attachments/:attachmentId", requirePermission("escalations:view"), rawAttachmentBody, async (request, response) => {
  const id = uuid.parse(request.params.id);
  const commentId = uuid.parse(request.params.commentId);
  const attachmentId = uuid.parse(request.params.attachmentId);
  const actor = request.auth!;
  await requireAccess(id, actor);
  const [comment] = await db.select().from(escalationComments).where(and(eq(escalationComments.id, commentId), eq(escalationComments.escalationId, id))).limit(1);
  if (!comment) throw new ApiError(404, "ESCALATION_COMMENT_NOT_FOUND", "The comment was not found.");
  const metadata = comment.attachmentMetadata.find((attachment) => attachment.id === attachmentId);
  if (!metadata) throw new ApiError(404, "ATTACHMENT_NOT_FOUND", "This photo was not listed on the comment.");
  const mimeType = (request.header("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const content = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
  validateAttachmentBytes(content, mimeType, PHOTO_TYPES);
  const name = safeAttachmentName(request.header("x-file-name"));
  if (metadata.driveFileId) return response.json({ data: metadata });
  if (name !== metadata.name || content.length !== metadata.size || mimeType !== metadata.type) {
    throw new ApiError(400, "ATTACHMENT_METADATA_MISMATCH", "The selected photo does not match the comment attachment details.");
  }
  const drive = await mailboxStatus();
  if (!drive.driveConfigured) throw new ApiError(503, "DRIVE_NOT_CONFIGURED", "Google Drive storage is not configured. Contact a Bark administrator.");
  if (!drive.driveAuthorized) throw new ApiError(503, "DRIVE_NOT_CONNECTED", "The shared Google account has not granted Bark Drive access. An administrator must reconnect Google from Team Email.");
  let driveFile;
  try {
    driveFile = await uploadDriveAttachment({ id: attachmentId, name, mimeType, content });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message.slice(0, 240) : "Unknown Google Drive error.";
    throw new ApiError(502, "DRIVE_UPLOAD_FAILED", `Google Drive could not save this comment photo: ${reason}`);
  }
  const updatedMetadata = { ...metadata, driveFileId: driveFile.id };
  try {
    await db.transaction(async (transaction) => {
      await transaction.update(escalationComments).set({
        attachmentMetadata: sql`CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(${escalationComments.attachmentMetadata}) AS attachment(value) WHERE attachment.value->>'id' = ${attachmentId}) THEN (SELECT jsonb_agg(CASE WHEN attachment.value->>'id' = ${attachmentId} THEN attachment.value || jsonb_build_object('driveFileId', ${driveFile.id}::text) ELSE attachment.value END) FROM jsonb_array_elements(${escalationComments.attachmentMetadata}) AS attachment(value)) ELSE ${escalationComments.attachmentMetadata} || ${JSON.stringify([updatedMetadata])}::jsonb END`,
      }).where(eq(escalationComments.id, commentId));
      await appendAudit(transaction, { actor, action: "escalation.comment_photo_uploaded", entityType: "escalation", entityId: id, newValue: { commentId, attachmentId, name, size: content.length }, requestId: request.requestId, ipAddress: request.ip });
    });
  } catch (error) {
    try { await deleteDriveAttachment(driveFile.id); } catch { /* Best-effort cleanup after a failed metadata update. */ }
    throw error;
  }
  response.status(201).json({ data: updatedMetadata });
});

router.get("/:id/comments/:commentId/attachments/:attachmentId", requirePermission("escalations:view"), async (request, response) => {
  const id = uuid.parse(request.params.id);
  const commentId = uuid.parse(request.params.commentId);
  const attachmentId = uuid.parse(request.params.attachmentId);
  await requireAccess(id, request.auth!);
  const [comment] = await db.select().from(escalationComments).where(and(eq(escalationComments.id, commentId), eq(escalationComments.escalationId, id))).limit(1);
  const attachment = comment?.attachmentMetadata.find((item) => item.id === attachmentId);
  if (!attachment) throw new ApiError(404, "ATTACHMENT_NOT_FOUND", "The comment photo was not found.");
  if (!attachment.driveFileId) throw new ApiError(404, "ATTACHMENT_FILE_MISSING", "This photo has not finished uploading yet.");
  const file = await downloadDriveAttachment(attachment.driveFileId);
  validateAttachmentBytes(file.content, file.mimeType, PHOTO_TYPES);
  response.setHeader("content-type", file.mimeType);
  response.setHeader("content-length", file.content.length);
  response.setHeader("content-disposition", `inline; filename*=UTF-8''${encodeURIComponent(attachment.name)}`);
  response.setHeader("cache-control", "private, no-store");
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("content-security-policy", "default-src 'none'; sandbox");
  response.send(file.content);
});

router.get("/:id", requirePermission("escalations:view"), async (request, response) => {
  const id = uuid.parse(request.params.id);
  const record = await requireAccess(id, request.auth!);
  const [comments, activity, ownership, clinic] = await Promise.all([
    db.select().from(escalationComments).where(eq(escalationComments.escalationId, id)).orderBy(asc(escalationComments.createdAt)),
    db.select().from(escalationActivity).where(eq(escalationActivity.escalationId, id)).orderBy(asc(escalationActivity.createdAt)),
    db.select().from(escalationOwnershipHistory).where(eq(escalationOwnershipHistory.escalationId, id)).orderBy(asc(escalationOwnershipHistory.assignedAt)),
    record.clinicId ? db.select({ id: clinics.id, name: clinics.name }).from(clinics).where(eq(clinics.id, record.clinicId)).limit(1).then((rows) => rows[0] ?? null) : Promise.resolve(null),
  ]);
  const people = await getPeople([record.reporterId, record.ownerId, ...comments.map((item) => item.authorId), ...activity.map((item) => item.actorId), ...ownership.flatMap((item) => [item.ownerId, item.assignedBy])]);
  response.json({ data: {
    ...record,
    reporter: people.get(record.reporterId),
    accountableOwner: people.get(record.ownerId),
    clinic: clinic?.name ?? null,
    comments: comments.map((comment) => ({ ...comment, author: people.get(comment.authorId) })),
    activity: activity.map((event) => ({ ...event, actor: people.get(event.actorId) })),
    ownershipHistory: ownership.map((entry) => ({ ...entry, owner: people.get(entry.ownerId), assignedBy: people.get(entry.assignedBy) })),
  } });
});

router.post("/:id/status", requirePermission("escalations:comment"), async (request, response) => {
  const id = uuid.parse(request.params.id);
  const input = parseBody(request, statusSchema);
  const actor = request.auth!;
  const current = await requireAccess(id, actor);
  if (!canTransitionEscalation(current.status as EscalationStatus, input.status)) throw new ApiError(409, "ESCALATION_TRANSITION_INVALID", `Cannot move from ${current.status} to ${input.status}.`);
  if (["Resolved", "Reopened"].includes(input.status) && !input.reason) throw new ApiError(400, "REASON_REQUIRED", `A reason is required when setting status to ${input.status}.`);
  if (input.status === "Closed" && !actor.permissions.has("escalations:close") && !actor.permissions.has("escalations:manage:any")) throw new ApiError(403, "PERMISSION_DENIED", "You cannot close escalations.");
  if (current.ownerId !== actor.userId && !actor.permissions.has("escalations:assign") && !actor.permissions.has("escalations:manage:any")) throw new ApiError(403, "PERMISSION_DENIED", "Only the owner or an authorized lead can change this status.");
  const [updated] = await db.transaction(async (transaction) => {
    const now = new Date();
    const records = await transaction.update(escalations).set({ status: input.status, resolvedAt: input.status === "Resolved" ? now : input.status === "Reopened" ? null : current.resolvedAt, closedAt: input.status === "Closed" ? now : input.status === "Reopened" ? null : current.closedAt, updatedAt: now }).where(eq(escalations.id, id)).returning();
    const [activity] = await transaction.insert(escalationActivity).values({ escalationId: id, actorId: actor.userId, action: "status-changed", previousValue: { status: current.status }, newValue: { status: input.status }, reason: input.reason ?? null }).returning({ id: escalationActivity.id });
    await transaction.insert(escalationSheetOutbox).values({ escalationId: id, activityId: activity!.id });
    await appendAudit(transaction, { actor, action: "escalation.status_changed", entityType: "escalation", entityId: id, previousValue: { status: current.status }, newValue: { status: input.status }, reason: input.reason, requestId: request.requestId, ipAddress: request.ip });
    return records;
  });
  wakeEscalationSheetSync();
  if (input.status === "Resolved") void sendEscalationUpdateEmail(id, "Escalation resolved");
  response.json({ data: updated });
});

router.post("/:id/assign", requirePermission("escalations:assign"), async (request, response) => {
  const id = uuid.parse(request.params.id);
  const input = parseBody(request, assignSchema);
  const actor = request.auth!;
  const current = await requireAccess(id, actor);
  const [owner] = await db.select({ id: users.id, department: users.department }).from(users).where(and(eq(users.id, input.ownerId), eq(users.accountStatus, "active"))).limit(1);
  if (!owner) throw new ApiError(400, "OWNER_INVALID", "Select an active owner.");
  const [updated] = await db.transaction(async (transaction) => {
    const records = await transaction.update(escalations).set({ ownerId: owner.id, responsibleDepartment: owner.department, updatedAt: new Date() }).where(eq(escalations.id, id)).returning();
    await transaction.insert(escalationOwnershipHistory).values({ escalationId: id, ownerId: owner.id, assignedBy: actor.userId, reason: input.reason });
    const [activity] = await transaction.insert(escalationActivity).values({ escalationId: id, actorId: actor.userId, action: "owner-transferred", previousValue: { ownerId: current.ownerId }, newValue: { ownerId: owner.id }, reason: input.reason }).returning({ id: escalationActivity.id });
    await transaction.insert(escalationSheetOutbox).values({ escalationId: id, activityId: activity!.id });
    await transaction.insert(notifications).values({ userId: owner.id, channel: "email", templateKey: "escalation.assigned", payload: { escalationId: id, reference: current.reference } });
    await appendAudit(transaction, { actor, action: "escalation.assigned", entityType: "escalation", entityId: id, previousValue: { ownerId: current.ownerId }, newValue: { ownerId: owner.id }, reason: input.reason, requestId: request.requestId, ipAddress: request.ip });
    return records;
  });
  wakeEscalationSheetSync();
  response.json({ data: updated });
});

router.post("/:id/tier", requirePermission("escalations:tier:2"), async (request, response) => {
  const id = uuid.parse(request.params.id);
  const input = parseBody(request, tierSchema);
  const actor = request.auth!;
  const current = await requireAccess(id, actor);
  if (input.tier !== current.tier + 1) throw new ApiError(409, "ESCALATION_TIER_INVALID", "Escalation tiers can only increase one level at a time.");
  const permission = requiredPermissionForTier(input.tier);
  if (permission && !actor.permissions.has(permission) && !actor.permissions.has("escalations:manage:any")) throw new ApiError(403, "PERMISSION_DENIED", `You cannot increase an escalation to tier ${input.tier}.`);
  const [updated] = await db.transaction(async (transaction) => {
    const records = await transaction.update(escalations).set({ tier: input.tier, updatedAt: new Date() }).where(eq(escalations.id, id)).returning();
    const [activity] = await transaction.insert(escalationActivity).values({ escalationId: id, actorId: actor.userId, action: "tier-increased", previousValue: { tier: current.tier }, newValue: { tier: input.tier }, reason: input.reason }).returning({ id: escalationActivity.id });
    await transaction.insert(escalationSheetOutbox).values({ escalationId: id, activityId: activity!.id });
    await appendAudit(transaction, { actor, action: "escalation.tier_increased", entityType: "escalation", entityId: id, previousValue: { tier: current.tier }, newValue: { tier: input.tier }, reason: input.reason, requestId: request.requestId, ipAddress: request.ip });
    return records;
  });
  wakeEscalationSheetSync();
  void sendEscalationUpdateEmail(id, `Escalation tier increased to ${input.tier}`);
  response.json({ data: updated });
});

router.post("/:id/comments", requirePermission("escalations:view"), async (request, response) => {
  const id = uuid.parse(request.params.id);
  const input = parseBody(request, commentSchema);
  const actor = request.auth!;
  await requireAccess(id, actor);
  const [comment] = await db.transaction(async (transaction) => {
    const records = await transaction.insert(escalationComments).values({ escalationId: id, authorId: actor.userId, body: input.body.trim(), visibility: input.visibility, attachmentMetadata: input.attachments }).returning();
    const created = records[0]!;
    const [activity] = await transaction.insert(escalationActivity).values({ escalationId: id, actorId: actor.userId, action: "comment-added", newValue: { commentId: created.id, visibility: created.visibility }, reason: input.visibility === "shared" ? "Shared comment added" : "Internal comment added" }).returning({ id: escalationActivity.id });
    await transaction.insert(escalationSheetOutbox).values({ escalationId: id, activityId: activity!.id });
    await appendAudit(transaction, { actor, action: "escalation.comment_added", entityType: "escalation", entityId: id, newValue: { commentId: created.id, visibility: created.visibility, attachmentCount: input.attachments.length }, requestId: request.requestId, ipAddress: request.ip });
    return records;
  });
  wakeEscalationSheetSync();
  response.status(201).json({ data: comment });
});

export { router as escalationRouter };
