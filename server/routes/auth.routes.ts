import { createHash, randomBytes, randomUUID } from "node:crypto";
import { raw, Router } from "express";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { auditEvents, authenticationAttempts, passwordResetTokens, roles, sessions, users } from "../db/schema.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { employeeResponse, hashSessionToken, loadPrincipalByToken } from "../auth/session.js";
import { requireAuth } from "../middleware/auth.js";
import { ApiError } from "../lib/errors.js";
import { MAX_ATTACHMENT_BYTES, PHOTO_TYPES, safeAttachmentName, validateAttachmentBytes } from "../lib/attachment-utils.js";
import { parseBody } from "../lib/validation.js";
import { appendAudit } from "../services/audit.service.js";
import { deleteDriveAttachment, downloadDriveAttachment, uploadDriveAttachment } from "../services/google-drive.service.js";
import { mailboxStatus } from "../services/gmail-api.service.js";
import { sendPasswordResetEmail } from "../services/password-reset-email.service.js";
import { logger } from "../lib/logger.js";

const router = Router();
const loginSchema = z.object({ email: z.string().email().transform((value) => value.trim().toLowerCase()), password: z.string().min(1).max(1024), rememberMe: z.boolean().default(false) });
const googleLoginSchema = z.object({ credential: z.string().min(1).max(10_000) });
const forgotPasswordSchema = z.object({ email: z.string().email().transform((value) => value.trim().toLowerCase()) });
const resetPasswordSchema = z.object({ token: z.string().min(32).max(128), password: z.string().min(14).max(1024) });

function googleProvisioningPolicy(email: string) {
  const domain = email.slice(email.lastIndexOf("@") + 1);
  if (domain === "supertails.com" || domain === "supertails.in") {
    return { roleKey: "sales-agent", department: "Sales" } as const;
  }
  if (domain === "starwalkspl.com") {
    return { roleKey: "outsource-agent", department: "Outsource" } as const;
  }
  return null;
}
const profileSchema = z.object({
  displayName: z.string().trim().min(2).max(160),
  contactPhone: z.string().trim().max(40).nullable(),
  profileBio: z.string().trim().max(500).nullable(),
});
const rawAvatarBody = raw({ type: () => true, limit: MAX_ATTACHMENT_BYTES });
const cookieOptions = { httpOnly: true, secure: env.APP_ORIGIN.startsWith("https://"), sameSite: "lax" as const, path: "/", maxAge: env.SESSION_TTL_HOURS * 60 * 60 * 1000 };
const googleAuthClient = new OAuth2Client();

function hashResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

router.post("/forgot-password", async (request, response) => {
  const input = parseBody(request, forgotPasswordSchema);
  const ipAddress = request.ip ?? "unknown";
  const now = new Date();
  const windowStart = new Date(now.getTime() - 15 * 60_000);
  const [requests] = await db.select({ value: count() }).from(passwordResetTokens)
    .where(and(eq(passwordResetTokens.email, input.email), eq(passwordResetTokens.ipAddress, ipAddress), gt(passwordResetTokens.createdAt, windowStart)));
  if ((requests?.value ?? 0) >= 5) throw new ApiError(429, "RESET_RATE_LIMITED", "Too many reset requests. Please wait and try again.");

  const [user] = await db.select({ id: users.id }).from(users).where(and(eq(users.email, input.email), eq(users.accountStatus, "active"))).limit(1);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + 30 * 60_000);
  await db.insert(passwordResetTokens).values({ userId: user?.id ?? null, email: input.email, tokenHash: hashResetToken(token), ipAddress, expiresAt });
  const resetUrl = new URL("/forgot-password", env.APP_ORIGIN);
  resetUrl.searchParams.set("token", token);
  if (user?.id) {
    try {
      await sendPasswordResetEmail({ email: input.email, resetUrl: resetUrl.toString(), expiresInMinutes: 30 });
    } catch (error) {
      logger.error({ err: error }, "Password reset email failed");
    }
  }
  response.json({
    data: {
      message: env.allowLocalPasswordResetLinks
        ? "If an active account matches that email, use the local reset link below."
        : "If an active account matches that email, reset instructions have been sent.",
      ...(env.allowLocalPasswordResetLinks ? { localResetUrl: resetUrl.toString() } : {}),
    },
  });
});

router.post("/reset-password", async (request, response) => {
  const input = parseBody(request, resetPasswordSchema);
  const now = new Date();
  const tokenHash = hashResetToken(input.token);
  const reset = await db.transaction(async (transaction) => {
    const [consumed] = await transaction.update(passwordResetTokens)
      .set({ consumedAt: now })
      .where(and(eq(passwordResetTokens.tokenHash, tokenHash), isNull(passwordResetTokens.consumedAt), gt(passwordResetTokens.expiresAt, now)))
      .returning({ userId: passwordResetTokens.userId });
    if (!consumed?.userId) return null;

    const [user] = await transaction.select({ id: users.id, email: users.email, accountStatus: users.accountStatus }).from(users)
      .where(and(eq(users.id, consumed.userId), eq(users.accountStatus, "active"))).limit(1);
    if (!user) return null;
    const passwordHash = await hashPassword(input.password);
    await transaction.update(users).set({ passwordHash, failedLoginCount: 0, lockedUntil: null, updatedAt: now }).where(eq(users.id, user.id));
    await transaction.update(passwordResetTokens).set({ consumedAt: now }).where(and(eq(passwordResetTokens.userId, user.id), isNull(passwordResetTokens.consumedAt)));
    await transaction.update(sessions).set({ revokedAt: now, revokedReason: "Password reset" }).where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt)));
    await transaction.insert(auditEvents).values({ actorId: user.id, actorRole: "self-service", action: "auth.password_reset", entityType: "user", entityId: user.id, newValue: { passwordChanged: true, sessionsRevoked: true }, requestId: request.requestId, ipAddress: request.ip ?? null });
    return { id: user.id, email: user.email };
  });
  if (!reset) throw new ApiError(400, "RESET_TOKEN_INVALID", "This password reset link is invalid or has expired.");
  response.json({ data: { message: "Your password has been reset. Sign in with your new password." } });
});

router.post("/google", async (request, response) => {
  if (!env.GOOGLE_CLIENT_ID) throw new ApiError(503, "GOOGLE_SIGNIN_UNAVAILABLE", "Google sign-in has not been configured yet.");
  const input = parseBody(request, googleLoginSchema);
  let payload;
  try {
    const ticket = await googleAuthClient.verifyIdToken({ idToken: input.credential, audience: env.GOOGLE_CLIENT_ID });
    payload = ticket.getPayload();
  } catch {
    throw new ApiError(401, "GOOGLE_CREDENTIAL_INVALID", "Google could not verify this sign-in. Please try again.");
  }

  const email = payload?.email?.trim().toLowerCase();
  if (!payload?.sub || !email || payload.email_verified !== true) {
    throw new ApiError(401, "GOOGLE_EMAIL_UNVERIFIED", "Use a Google account with a verified email address.");
  }

  let [record] = await db.select({ id: users.id, accountStatus: users.accountStatus, lockedUntil: users.lockedUntil })
    .from(users).where(eq(sql`lower(${users.email})`, email)).limit(1);
  if (!record) {
    const policy = googleProvisioningPolicy(email);
    if (!policy) throw new ApiError(403, "ACCOUNT_UNAVAILABLE", "This Google account is not provisioned. Contact an administrator for access.");

    record = await db.transaction(async (transaction) => {
      const [existing] = await transaction.select({ id: users.id, accountStatus: users.accountStatus, lockedUntil: users.lockedUntil })
        .from(users).where(eq(sql`lower(${users.email})`, email)).limit(1);
      if (existing) return existing;

      const [role] = await transaction.select({ id: roles.id, active: roles.active }).from(roles)
        .where(eq(roles.key, policy.roleKey)).limit(1);
      if (!role?.active) throw new ApiError(503, "GOOGLE_PROVISIONING_UNAVAILABLE", "Automatic account setup is temporarily unavailable. Contact an administrator.");

      const displayName = payload?.name?.trim().slice(0, 160) || email.slice(0, email.indexOf("@")).slice(0, 160);
      const passwordHash = await hashPassword(randomBytes(48).toString("base64url"));
      const [created] = await transaction.insert(users).values({
        employeeCode: `SSO-${randomUUID()}`,
        email,
        displayName,
        passwordHash,
        roleId: role.id,
        department: policy.department,
        assignment: "Unassigned",
        clearanceLevel: 10,
        accountStatus: "active",
      }).onConflictDoNothing().returning({ id: users.id, accountStatus: users.accountStatus, lockedUntil: users.lockedUntil });

      if (created) {
        await transaction.insert(auditEvents).values({
          actorId: null,
          actorRole: "system",
          action: "auth.google_auto_provisioned",
          entityType: "user",
          entityId: created.id,
          newValue: { email, roleKey: policy.roleKey, rule: "verified-google-email-domain" },
          reason: "Account created by the configured Google email domain policy.",
          requestId: request.requestId,
          ipAddress: request.ip ?? null,
        });
        return created;
      }

      // Another sign-in may have created this email concurrently. Keep that row's role and status.
      const [raced] = await transaction.select({ id: users.id, accountStatus: users.accountStatus, lockedUntil: users.lockedUntil })
        .from(users).where(eq(sql`lower(${users.email})`, email)).limit(1);
      if (!raced) throw new ApiError(500, "GOOGLE_PROVISIONING_FAILED", "The account could not be created. Please try again.");
      return raced;
    });
  }
  const [accountRole] = await db.select({ active: roles.active }).from(users).innerJoin(roles, eq(users.roleId, roles.id)).where(eq(users.id, record.id)).limit(1);
  if (!accountRole?.active) throw new ApiError(403, "ACCOUNT_UNAVAILABLE", "This account is unavailable. Contact an administrator for access.");
  const active = record.accountStatus === "active" && (!record.lockedUntil || record.lockedUntil <= new Date());
  if (!active) throw new ApiError(403, "ACCOUNT_UNAVAILABLE", "This account is unavailable. Contact an administrator for access.");

  const token = randomBytes(32).toString("base64url");
  const ttlMs = env.SESSION_TTL_HOURS * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);
  const ipAddress = request.ip ?? "unknown";
  const [session] = await db.insert(sessions).values({ userId: record.id, tokenHash: hashSessionToken(token), ipAddress, userAgent: request.header("user-agent") ?? null, expiresAt }).returning({ id: sessions.id });
  if (!session) throw new ApiError(500, "SESSION_CREATE_FAILED", "The session could not be created.");
  await db.update(users).set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date(), updatedAt: new Date() }).where(eq(users.id, record.id));
  const principal = await loadPrincipalByToken(token);
  if (!principal) throw new ApiError(500, "SESSION_CREATE_FAILED", "The session could not be loaded.");
  await appendAudit(db, { actor: principal, action: "auth.google_login", entityType: "session", entityId: session.id, requestId: request.requestId, ipAddress });
  response.cookie(env.SESSION_COOKIE_NAME, token, { ...cookieOptions, maxAge: ttlMs }).status(200).json({ data: { employee: employeeResponse(principal), expiresAt } });
});

router.post("/login", async (request, response) => {
  const input = parseBody(request, loginSchema);
  const ipAddress = request.ip ?? "unknown";
  const windowStart = new Date(Date.now() - 15 * 60_000);
  const [attempts] = await db.select({ value: count() }).from(authenticationAttempts).where(and(eq(authenticationAttempts.email, input.email), eq(authenticationAttempts.ipAddress, ipAddress), eq(authenticationAttempts.succeeded, false), gt(authenticationAttempts.attemptedAt, windowStart)));
  if ((attempts?.value ?? 0) >= 8) throw new ApiError(429, "LOGIN_RATE_LIMITED", "Too many unsuccessful sign-in attempts. Try again later.");

  const [record] = await db.select({
    id: users.id, passwordHash: users.passwordHash, accountStatus: users.accountStatus, lockedUntil: users.lockedUntil,
  }).from(users).innerJoin(roles, eq(users.roleId, roles.id)).where(and(eq(users.email, input.email), eq(roles.active, true))).limit(1);

  const validPassword = record ? await verifyPassword(input.password, record.passwordHash) : (await hashPassword(input.password), false);
  const active = record?.accountStatus === "active" && (!record.lockedUntil || record.lockedUntil <= new Date());
  await db.insert(authenticationAttempts).values({ email: input.email, ipAddress, succeeded: Boolean(record && validPassword && active) });

  if (!record || !validPassword || !active) {
    if (record) {
      const lock = (attempts?.value ?? 0) >= 6 ? new Date(Date.now() + 15 * 60_000) : null;
      await db.update(users).set({ failedLoginCount: (attempts?.value ?? 0) + 1, lockedUntil: lock, updatedAt: new Date() }).where(eq(users.id, record.id));
    }
    throw new ApiError(401, "INVALID_CREDENTIALS", "The email or password is incorrect, or the account is unavailable.");
  }

  const token = randomBytes(32).toString("base64url");
  const ttlMs = input.rememberMe ? 30 * 24 * 60 * 60 * 1000 : env.SESSION_TTL_HOURS * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);
  const [session] = await db.insert(sessions).values({ userId: record.id, tokenHash: hashSessionToken(token), ipAddress, userAgent: request.header("user-agent") ?? null, expiresAt }).returning({ id: sessions.id });
  if (!session) throw new ApiError(500, "SESSION_CREATE_FAILED", "The session could not be created.");
  await db.update(users).set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date(), updatedAt: new Date() }).where(eq(users.id, record.id));

  const principal = await loadPrincipalByToken(token);
  if (!principal) throw new ApiError(500, "SESSION_CREATE_FAILED", "The session could not be loaded.");
  await appendAudit(db, { actor: principal, action: "auth.login", entityType: "session", entityId: session.id, requestId: request.requestId, ipAddress });
  response.cookie(env.SESSION_COOKIE_NAME, token, { ...cookieOptions, maxAge: ttlMs }).status(200).json({ data: { employee: employeeResponse(principal), expiresAt } });
});

router.get("/session", requireAuth, (request, response) => {
  response.json({ data: { employee: employeeResponse(request.auth!), sessionId: request.auth!.sessionId } });
});

function sendAvatar(response: import("express").Response, content: Buffer, mimeType: string) {
  response.setHeader("content-type", mimeType);
  response.setHeader("content-length", content.length);
  response.setHeader("content-disposition", "inline");
  response.setHeader("cache-control", "private, no-store");
  response.setHeader("x-content-type-options", "nosniff");
  response.send(content);
}

async function serveUserAvatar(userId: string, response: import("express").Response) {
  const [profile] = await db.select({ avatarData: users.avatarData, avatarDriveFileId: users.avatarDriveFileId })
    .from(users).where(and(eq(users.id, userId), eq(users.accountStatus, "active"))).limit(1);
  if (!profile) throw new ApiError(404, "PROFILE_NOT_FOUND", "The profile could not be found.");
  if (profile.avatarDriveFileId) {
    const file = await downloadDriveAttachment(profile.avatarDriveFileId);
    validateAttachmentBytes(file.content, file.mimeType, PHOTO_TYPES);
    return sendAvatar(response, file.content, file.mimeType);
  }

  const match = profile.avatarData ? /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(profile.avatarData) : null;
  if (!match) return response.sendStatus(404);
  const mimeType = `image/${match[1]}`;
  const content = Buffer.from(match[2]!, "base64");
  validateAttachmentBytes(content, mimeType, PHOTO_TYPES);

  // Existing database avatars migrate to Drive the next time they are viewed while Drive is connected.
  const drive = await mailboxStatus();
  if (drive.driveConfigured && drive.driveAuthorized) {
    try {
      const file = await uploadDriveAttachment({ id: `profile-legacy-${userId}`, name: `profile-${userId}.${match[1]}`, mimeType, content });
      await db.update(users).set({ avatarDriveFileId: file.id, avatarData: null, updatedAt: new Date() }).where(eq(users.id, userId));
      const stored = await downloadDriveAttachment(file.id);
      validateAttachmentBytes(stored.content, stored.mimeType, PHOTO_TYPES);
      return sendAvatar(response, stored.content, stored.mimeType);
    } catch (cause) {
      logger.warn({ error: cause instanceof Error ? cause.message : String(cause), userId }, "Could not migrate the legacy profile photo to Google Drive");
    }
  }
  return sendAvatar(response, content, mimeType);
}

router.get("/profile", requireAuth, async (request, response) => {
  const actor = request.auth!;
  const [profile] = await db.select({ id: users.id, displayName: users.displayName, email: users.email, department: users.department, assignment: users.assignment, contactPhone: users.contactPhone, profileBio: users.profileBio, avatarDriveFileId: users.avatarDriveFileId, avatarData: users.avatarData })
    .from(users).where(eq(users.id, actor.userId)).limit(1);
  if (!profile) throw new ApiError(404, "PROFILE_NOT_FOUND", "The profile could not be found.");
  const { avatarDriveFileId, avatarData, ...publicProfile } = profile;
  response.json({ data: { ...publicProfile, hasAvatar: Boolean(avatarDriveFileId || avatarData) } });
});

router.get("/profile/avatar", requireAuth, async (request, response) => serveUserAvatar(request.auth!.userId, response));
router.get("/profile/avatar/:userId", requireAuth, async (request, response) => {
  const userId = z.string().uuid().parse(request.params.userId);
  await serveUserAvatar(userId, response);
});

router.post("/profile/avatar", requireAuth, rawAvatarBody, async (request, response) => {
  const actor = request.auth!;
  const content = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
  const mimeType = (request.header("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  validateAttachmentBytes(content, mimeType, PHOTO_TYPES);
  const name = safeAttachmentName(request.header("x-file-name"));
  const drive = await mailboxStatus();
  if (!drive.driveConfigured) throw new ApiError(503, "DRIVE_NOT_CONFIGURED", "Google Drive storage is not configured. Contact a Bark administrator.");
  if (!drive.driveAuthorized) throw new ApiError(503, "DRIVE_NOT_CONNECTED", "The shared Google account has not granted Bark Drive access. An administrator must reconnect Google from Team Email.");

  const [current] = await db.select({ avatarDriveFileId: users.avatarDriveFileId }).from(users).where(eq(users.id, actor.userId)).limit(1);
  if (!current) throw new ApiError(404, "PROFILE_NOT_FOUND", "The profile could not be found.");
  let storedFile: Awaited<ReturnType<typeof uploadDriveAttachment>>;
  try {
    storedFile = await uploadDriveAttachment({ id: `profile-${actor.userId}-${randomBytes(8).toString("hex")}`, name, mimeType, content });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message.slice(0, 240) : "Unknown Google Drive error.";
    throw new ApiError(502, "DRIVE_UPLOAD_FAILED", `Google Drive could not save your profile photo: ${reason}`);
  }
  try {
    await db.transaction(async (transaction) => {
      await transaction.update(users).set({ avatarDriveFileId: storedFile.id, avatarData: null, updatedAt: new Date() }).where(eq(users.id, actor.userId));
      await appendAudit(transaction, { actor, action: "profile.avatar_uploaded", entityType: "user", entityId: actor.userId, previousValue: { hasAvatar: Boolean(current.avatarDriveFileId) }, newValue: { hasAvatar: true, type: mimeType, size: content.length }, requestId: request.requestId, ipAddress: request.ip });
    });
  } catch (cause) {
    try { await deleteDriveAttachment(storedFile.id); } catch { /* Keep the database error and best-effort cleanup of the uploaded file. */ }
    throw cause;
  }
  if (current.avatarDriveFileId && current.avatarDriveFileId !== storedFile.id) {
    try { await deleteDriveAttachment(current.avatarDriveFileId); } catch (cause) { logger.warn({ error: cause instanceof Error ? cause.message : String(cause), userId: actor.userId }, "Could not delete the replaced profile photo from Google Drive"); }
  }
  response.status(201).json({ data: { hasAvatar: true } });
});

router.delete("/profile/avatar", requireAuth, async (request, response) => {
  const actor = request.auth!;
  const [current] = await db.select({ avatarDriveFileId: users.avatarDriveFileId, avatarData: users.avatarData }).from(users).where(eq(users.id, actor.userId)).limit(1);
  if (!current) throw new ApiError(404, "PROFILE_NOT_FOUND", "The profile could not be found.");
  await db.transaction(async (transaction) => {
    await transaction.update(users).set({ avatarDriveFileId: null, avatarData: null, updatedAt: new Date() }).where(eq(users.id, actor.userId));
    await appendAudit(transaction, { actor, action: "profile.avatar_removed", entityType: "user", entityId: actor.userId, previousValue: { hasAvatar: Boolean(current.avatarDriveFileId || current.avatarData) }, newValue: { hasAvatar: false }, requestId: request.requestId, ipAddress: request.ip });
  });
  if (current.avatarDriveFileId) {
    try { await deleteDriveAttachment(current.avatarDriveFileId); } catch (cause) { logger.warn({ error: cause instanceof Error ? cause.message : String(cause), userId: actor.userId }, "Could not delete the removed profile photo from Google Drive"); }
  }
  response.json({ data: { hasAvatar: false } });
});

router.patch("/profile", requireAuth, async (request, response) => {
  const input = parseBody(request, profileSchema);
  const actor = request.auth!;
  const [current] = await db.select({ displayName: users.displayName, contactPhone: users.contactPhone, profileBio: users.profileBio, avatarDriveFileId: users.avatarDriveFileId, avatarData: users.avatarData })
    .from(users).where(eq(users.id, actor.userId)).limit(1);
  if (!current) throw new ApiError(404, "PROFILE_NOT_FOUND", "The profile could not be found.");
  const [updated] = await db.transaction(async (transaction) => {
    const records = await transaction.update(users).set({ ...input, updatedAt: new Date() }).where(eq(users.id, actor.userId))
      .returning({ id: users.id, displayName: users.displayName, email: users.email, department: users.department, assignment: users.assignment, contactPhone: users.contactPhone, profileBio: users.profileBio });
    await appendAudit(transaction, { actor, action: "profile.updated", entityType: "user", entityId: actor.userId, previousValue: { displayName: current.displayName, contactPhoneChanged: Boolean(current.contactPhone), profileBio: current.profileBio, avatarChanged: Boolean(current.avatarDriveFileId || current.avatarData) }, newValue: { displayName: input.displayName, contactPhoneChanged: Boolean(input.contactPhone), profileBio: input.profileBio, avatarChanged: Boolean(current.avatarDriveFileId || current.avatarData) }, requestId: request.requestId, ipAddress: request.ip });
    return records;
  });
  response.json({ data: { ...updated, hasAvatar: Boolean(current.avatarDriveFileId || current.avatarData) } });
});

router.post("/logout", requireAuth, async (request, response) => {
  const actor = request.auth!;
  await db.transaction(async (transaction) => {
    await transaction.update(sessions).set({ revokedAt: new Date(), revokedReason: "User signed out" }).where(and(eq(sessions.id, actor.sessionId), isNull(sessions.revokedAt)));
    await appendAudit(transaction, { actor, action: "auth.logout", entityType: "session", entityId: actor.sessionId, requestId: request.requestId, ipAddress: request.ip });
  });
  response.clearCookie(env.SESSION_COOKIE_NAME, { httpOnly: true, secure: env.isProduction, sameSite: "lax", path: "/" }).status(204).end();
});

router.post("/logout-all", requireAuth, async (request, response) => {
  const actor = request.auth!;
  await db.transaction(async (transaction) => {
    await transaction.update(sessions).set({ revokedAt: new Date(), revokedReason: "All sessions revoked by user" }).where(and(eq(sessions.userId, actor.userId), isNull(sessions.revokedAt)));
    await appendAudit(transaction, { actor, action: "auth.logout_all", entityType: "user", entityId: actor.userId, requestId: request.requestId, ipAddress: request.ip });
  });
  response.clearCookie(env.SESSION_COOKIE_NAME, { httpOnly: true, secure: env.isProduction, sameSite: "lax", path: "/" }).status(204).end();
});

export { router as authRouter };
