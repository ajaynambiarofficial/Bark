import { eq } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db } from "../db/client.js";
import { teamEmailMailbox } from "../db/schema.js";
import { getGoogleDriveAccessToken } from "./gmail-api.service.js";

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";
const FOLDER_NAME = "Bark Escalation Attachments";
const MAX_FILE_BYTES = 8 * 1024 * 1024;

export interface DriveAttachment {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
}

async function driveRequest<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${accessToken}`, ...init?.headers },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new Error(result?.error?.message ?? `Google Drive returned HTTP ${response.status}.`);
  }
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

async function createFolder(accessToken: string): Promise<string> {
  const boundary = `bark_${randomBytes(16).toString("hex")}`;
  const metadata = { name: FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" };
  const body = [
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}`,
    `--${boundary}--`,
    "",
  ].join("\r\n");
  const result = await driveRequest<{ id?: string }>(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`,
    accessToken,
    { method: "POST", headers: { "content-type": `multipart/related; boundary=${boundary}` }, body },
  );
  if (!result.id) throw new Error("Google Drive did not return a folder ID.");
  return result.id;
}

async function getOrCreateFolder(accessToken: string): Promise<string> {
  const [mailbox] = await db.select({ driveFolderId: teamEmailMailbox.driveFolderId })
    .from(teamEmailMailbox).where(eq(teamEmailMailbox.id, "shared")).limit(1);
  if (mailbox?.driveFolderId) return mailbox.driveFolderId;

  const query = new URLSearchParams({
    q: `name = '${FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    pageSize: "1",
    fields: "files(id)",
    spaces: "drive",
  });
  const existing = await driveRequest<{ files?: Array<{ id: string }> }>(`${DRIVE_API}/files?${query}`, accessToken);
  const folderId = existing.files?.[0]?.id ?? await createFolder(accessToken);
  await db.update(teamEmailMailbox).set({ driveFolderId: folderId, updatedAt: new Date() }).where(eq(teamEmailMailbox.id, "shared"));
  return folderId;
}

async function findExistingAttachment(accessToken: string, folderId: string, attachmentId: string): Promise<DriveAttachment | null> {
  const query = new URLSearchParams({
    q: `'${folderId}' in parents and appProperties has { key='barkAttachmentId' and value='${attachmentId}' } and trashed = false`,
    pageSize: "1",
    fields: "files(id,name,mimeType,size)",
    spaces: "drive",
  });
  const result = await driveRequest<{ files?: DriveAttachment[] }>(`${DRIVE_API}/files?${query}`, accessToken);
  return result.files?.[0] ?? null;
}

export async function uploadDriveAttachment(input: { id: string; name: string; mimeType: string; content: Buffer }): Promise<DriveAttachment> {
  if (input.content.length < 1 || input.content.length > MAX_FILE_BYTES) throw new Error("The attachment must be between 1 byte and 8 MB.");
  const accessToken = await getGoogleDriveAccessToken();
  const folderId = await getOrCreateFolder(accessToken);
  const existing = await findExistingAttachment(accessToken, folderId, input.id);
  if (existing) return existing;
  const boundary = `bark_${randomBytes(16).toString("hex")}`;
  const metadata = { name: input.name, mimeType: input.mimeType, parents: [folderId], appProperties: { barkAttachmentId: input.id } };
  const prefix = Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${input.mimeType}\r\n\r\n`, "utf8");
  const suffix = Buffer.from(`\r\n--${boundary}--`, "utf8");
  const body = Buffer.concat([prefix, input.content, suffix]);
  return await driveRequest<DriveAttachment>(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,size`,
    accessToken,
    { method: "POST", headers: { "content-type": `multipart/related; boundary=${boundary}`, "content-length": String(body.length) }, body },
  );
}

export async function downloadDriveAttachment(fileId: string): Promise<{ content: Buffer; mimeType: string }> {
  const accessToken = await getGoogleDriveAccessToken();
  const metadata = await driveRequest<{ mimeType?: string; size?: string }>(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=mimeType,size`, accessToken);
  const size = Number(metadata.size ?? 0);
  if (size > MAX_FILE_BYTES) throw new Error("The stored attachment exceeds the Bark download limit.");
  const response = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new Error(result?.error?.message ?? `Google Drive returned HTTP ${response.status}.`);
  }
  const content = Buffer.from(await response.arrayBuffer());
  if (content.length > MAX_FILE_BYTES) throw new Error("The stored attachment exceeds the Bark download limit.");
  return { content, mimeType: metadata.mimeType ?? "application/octet-stream" };
}

export async function deleteDriveAttachment(fileId: string): Promise<void> {
  const accessToken = await getGoogleDriveAccessToken();
  await driveRequest<void>(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, accessToken, { method: "DELETE" });
}
