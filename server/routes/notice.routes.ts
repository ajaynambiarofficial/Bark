import { raw, Router } from "express";
import { and, asc, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { noticeAcknowledgements, noticeComments, notices, users } from "../db/schema.js";
import { ApiError } from "../lib/errors.js";
import { MAX_ATTACHMENT_BYTES, PHOTO_TYPES, safeAttachmentName, validateAttachmentBytes } from "../lib/attachment-utils.js";
import { parseBody } from "../lib/validation.js";
import { appendAudit } from "../services/audit.service.js";
import { deleteDriveAttachment, downloadDriveAttachment, uploadDriveAttachment } from "../services/google-drive.service.js";
import { mailboxStatus } from "../services/gmail-api.service.js";

const router = Router();
const idSchema = z.string().uuid();
const createSchema = z.object({
  title: z.string().trim().min(3).max(180),
  body: z.string().trim().min(1).max(10_000),
  type: z.enum(["general", "important", "reminder"]),
  cadence: z.enum(["once", "daily", "weekly"]),
  expiresAt: z.coerce.date(),
  attachments: z.array(z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(255), size: z.number().int().min(1).max(MAX_ATTACHMENT_BYTES), type: z.enum(["image/png", "image/jpeg", "image/webp"]) })).max(10).default([]),
});
const commentSchema = z.object({ body: z.string().trim().min(1).max(3000) });
const rawAttachmentBody = raw({ type: () => true, limit: MAX_ATTACHMENT_BYTES });
const uuidSchema = z.string().uuid();

function requirePublisher(clearanceLevel: number) {
  if (clearanceLevel <= 10) throw new ApiError(403, "NOTICE_PUBLISH_DENIED", "Only team leads, managers, and higher-level users can publish notices.");
}

async function requireDriveReady() {
  const status = await mailboxStatus();
  if (!status.driveConfigured) throw new ApiError(503, "DRIVE_NOT_CONFIGURED", "Google Drive storage is not configured. Contact a Bark administrator.");
  if (!status.driveAuthorized) throw new ApiError(503, "DRIVE_NOT_CONNECTED", "The shared Google account has not granted Bark Drive access. An administrator must reconnect Google from Team Email.");
}

async function activeNotice(id: string) {
  const [notice] = await db.select().from(notices).where(and(eq(notices.id, id), isNull(notices.archivedAt), gt(notices.expiresAt, new Date()))).limit(1);
  if (!notice) throw new ApiError(404, "NOTICE_NOT_FOUND", "This notice is no longer available.");
  return notice;
}

router.get("/", async (request, response) => {
  const actor = request.auth!;
  const now = new Date();
  const rows = await db.select({
    notice: notices,
    author: { id: users.id, displayName: users.displayName },
  }).from(notices).innerJoin(users, eq(notices.createdBy, users.id))
    .where(and(isNull(notices.archivedAt), gt(notices.expiresAt, now)))
    .orderBy(desc(notices.createdAt));
  const [counts, ownAcks, commentCounts] = await Promise.all([
    db.select({ noticeId: noticeAcknowledgements.noticeId, total: count() }).from(noticeAcknowledgements).groupBy(noticeAcknowledgements.noticeId),
    db.select({ noticeId: noticeAcknowledgements.noticeId }).from(noticeAcknowledgements).where(eq(noticeAcknowledgements.userId, actor.userId)),
    db.select({ noticeId: noticeComments.noticeId, total: count() }).from(noticeComments).groupBy(noticeComments.noticeId),
  ]);
  const countByNotice = new Map(counts.map((row) => [row.noticeId, Number(row.total)]));
  const commentsByNotice = new Map(commentCounts.map((row) => [row.noticeId, Number(row.total)]));
  const acknowledged = new Set(ownAcks.map((row) => row.noticeId));
  response.json({ data: { notices: rows.map(({ notice, author }) => ({
    ...notice,
    author,
    acknowledgedByMe: acknowledged.has(notice.id),
    acknowledgementCount: countByNotice.get(notice.id) ?? 0,
    commentCount: commentsByNotice.get(notice.id) ?? 0,
  })), canPublish: actor.clearanceLevel > 10 } });
});

router.get("/attachments/status", async (request, response) => {
  const actor = request.auth!;
  requirePublisher(actor.clearanceLevel);
  const status = await mailboxStatus();
  response.json({ data: { ready: status.driveConfigured && status.driveAuthorized, configured: status.driveConfigured, authorized: status.driveAuthorized } });
});

router.post("/", async (request, response) => {
  const input = parseBody(request, createSchema);
  const actor = request.auth!;
  requirePublisher(actor.clearanceLevel);
  if (input.expiresAt <= new Date()) throw new ApiError(400, "NOTICE_EXPIRY_INVALID", "Choose an expiry time in the future.");
  const [notice] = await db.transaction(async (transaction) => {
    const { attachments, ...noticeInput } = input;
    const created = await transaction.insert(notices).values({ ...noticeInput, attachmentMetadata: attachments, createdBy: actor.userId }).returning();
    const record = created[0];
    if (!record) throw new ApiError(500, "NOTICE_CREATE_FAILED", "The notice could not be created.");
    await appendAudit(transaction, { actor, action: "notice.created", entityType: "notice", entityId: record.id, newValue: { title: record.title, type: record.type, cadence: record.cadence, expiresAt: record.expiresAt.toISOString(), attachmentCount: attachments.length }, requestId: request.requestId, ipAddress: request.ip });
    return created;
  });
  response.status(201).json({ data: { ...notice, author: { id: actor.userId, displayName: actor.displayName }, acknowledgedByMe: false, acknowledgementCount: 0, commentCount: 0 } });
});

router.post("/:id/attachments/:attachmentId", rawAttachmentBody, async (request, response) => {
  const id = uuidSchema.parse(request.params.id);
  const attachmentId = uuidSchema.parse(request.params.attachmentId);
  const actor = request.auth!;
  const notice = await activeNotice(id);
  if (notice.createdBy !== actor.userId) requirePublisher(actor.clearanceLevel);
  const metadata = notice.attachmentMetadata.find((attachment) => attachment.id === attachmentId);
  if (!metadata) throw new ApiError(404, "ATTACHMENT_NOT_FOUND", "This photo was not listed on the notice.");
  const mimeType = (request.header("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  validateAttachmentBytes(Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0), mimeType, PHOTO_TYPES);
  const content = request.body as Buffer;
  const name = safeAttachmentName(request.header("x-file-name"));
  if (metadata.driveFileId) return response.json({ data: metadata });
  if (name !== metadata.name || content.length !== metadata.size || mimeType !== metadata.type) {
    throw new ApiError(400, "ATTACHMENT_METADATA_MISMATCH", "The selected photo no longer matches the notice. Choose the original photo again.");
  }
  await requireDriveReady();

  let driveFile;
  try {
    driveFile = await uploadDriveAttachment({ id: attachmentId, name, mimeType, content });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message.slice(0, 240) : "Unknown Google Drive error.";
    throw new ApiError(502, "DRIVE_UPLOAD_FAILED", `Google Drive could not save this photo: ${reason}`);
  }
  const updatedMetadata = { ...metadata, driveFileId: driveFile.id };
  try {
    await db.transaction(async (transaction) => {
      await transaction.update(notices).set({
        attachmentMetadata: sql`CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(${notices.attachmentMetadata}) AS attachment(value) WHERE attachment.value->>'id' = ${attachmentId}) THEN (SELECT jsonb_agg(CASE WHEN attachment.value->>'id' = ${attachmentId} THEN attachment.value || jsonb_build_object('driveFileId', ${driveFile.id}) ELSE attachment.value END) FROM jsonb_array_elements(${notices.attachmentMetadata}) AS attachment(value)) ELSE ${notices.attachmentMetadata} || ${JSON.stringify([updatedMetadata])}::jsonb END`,
        updatedAt: new Date(),
      }).where(eq(notices.id, id));
      await appendAudit(transaction, { actor, action: "notice.attachment_uploaded", entityType: "notice", entityId: id, newValue: { attachmentId, name, size: content.length, type: mimeType }, requestId: request.requestId, ipAddress: request.ip });
    });
  } catch (error) {
    try { await deleteDriveAttachment(driveFile.id); } catch { /* Preserve the database failure; Drive cleanup is best-effort. */ }
    throw error;
  }
  response.status(201).json({ data: updatedMetadata });
});

router.get("/:id/attachments/:attachmentId", async (request, response) => {
  const id = uuidSchema.parse(request.params.id);
  const attachmentId = uuidSchema.parse(request.params.attachmentId);
  const notice = await activeNotice(id);
  const attachment = notice.attachmentMetadata.find((item) => item.id === attachmentId);
  if (!attachment) throw new ApiError(404, "ATTACHMENT_NOT_FOUND", "The photo was not found on this notice.");
  if (!attachment.driveFileId) throw new ApiError(404, "ATTACHMENT_FILE_MISSING", "This photo has not finished uploading yet.");
  const file = await downloadDriveAttachment(attachment.driveFileId);
  if (!PHOTO_TYPES.has(file.mimeType)) throw new ApiError(415, "ATTACHMENT_TYPE_UNSUPPORTED", "This stored file is not a supported photo.");
  response.setHeader("content-type", file.mimeType);
  response.setHeader("content-length", file.content.length);
  response.setHeader("content-disposition", `inline; filename*=UTF-8''${encodeURIComponent(attachment.name)}`);
  response.setHeader("cache-control", "private, no-store");
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("content-security-policy", "default-src 'none'; sandbox");
  response.send(file.content);
});

router.get("/:id/comments", async (request, response) => {
  const id = idSchema.parse(request.params.id);
  await activeNotice(id);
  const rows = await db.select({ id: noticeComments.id, body: noticeComments.body, createdAt: noticeComments.createdAt, author: { id: users.id, displayName: users.displayName } })
    .from(noticeComments).innerJoin(users, eq(noticeComments.authorId, users.id))
    .where(eq(noticeComments.noticeId, id)).orderBy(asc(noticeComments.createdAt));
  response.json({ data: rows });
});

router.post("/:id/comments", async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const input = parseBody(request, commentSchema);
  const actor = request.auth!;
  await activeNotice(id);
  const [comment] = await db.insert(noticeComments).values({ noticeId: id, authorId: actor.userId, body: input.body }).returning();
  response.status(201).json({ data: { ...comment, author: { id: actor.userId, displayName: actor.displayName } } });
});

router.post("/:id/acknowledge", async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const actor = request.auth!;
  await activeNotice(id);
  await db.insert(noticeAcknowledgements).values({ noticeId: id, userId: actor.userId }).onConflictDoNothing();
  const [summary] = await db.select({ total: count() }).from(noticeAcknowledgements).where(eq(noticeAcknowledgements.noticeId, id));
  response.json({ data: { acknowledged: true, acknowledgementCount: Number(summary?.total ?? 0) } });
});

router.post("/:id/archive", async (request, response) => {
  const id = idSchema.parse(request.params.id);
  const actor = request.auth!;
  const [notice] = await db.select().from(notices).where(and(eq(notices.id, id), isNull(notices.archivedAt))).limit(1);
  if (!notice) throw new ApiError(404, "NOTICE_NOT_FOUND", "The notice was not found.");
  if (notice.createdBy !== actor.userId) requirePublisher(actor.clearanceLevel);
  await db.transaction(async (transaction) => {
    await transaction.update(notices).set({ archivedAt: new Date(), archivedBy: actor.userId, updatedAt: new Date() }).where(eq(notices.id, id));
    await appendAudit(transaction, { actor, action: "notice.archived", entityType: "notice", entityId: id, previousValue: { archivedAt: null }, newValue: { archivedBy: actor.userId }, requestId: request.requestId, ipAddress: request.ip });
  });
  response.json({ data: { archived: true } });
});

export const noticeRouter = router;
