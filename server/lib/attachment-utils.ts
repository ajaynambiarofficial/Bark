import { ApiError } from "./errors.js";

export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
export const PHOTO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
export const ESCALATION_ATTACHMENT_TYPES = new Set([...PHOTO_TYPES, "application/pdf", "text/plain"]);

export function safeAttachmentName(value: string | undefined) {
  if (!value || value.length > 1024) throw new ApiError(400, "ATTACHMENT_NAME_INVALID", "The attachment filename is invalid.");
  let decoded: string;
  try { decoded = decodeURIComponent(value); } catch { throw new ApiError(400, "ATTACHMENT_NAME_INVALID", "The attachment filename is invalid."); }
  const name = decoded.replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim();
  if (!name || name.length > 255) throw new ApiError(400, "ATTACHMENT_NAME_INVALID", "The attachment filename is invalid.");
  return name;
}

export function validateAttachmentBytes(content: Buffer, type: string, allowedTypes: Set<string> = ESCALATION_ATTACHMENT_TYPES) {
  if (!allowedTypes.has(type)) throw new ApiError(400, "ATTACHMENT_TYPE_UNSUPPORTED", allowedTypes === PHOTO_TYPES ? "Choose a PNG, JPEG, or WEBP image." : "Choose a PNG, JPEG, WEBP, PDF, or plain text file.");
  if (!content.length || content.length > MAX_ATTACHMENT_BYTES) throw new ApiError(413, "ATTACHMENT_SIZE_INVALID", "Attachments must be between 1 byte and 8 MB.");
  let validText = false;
  if (type === "text/plain" && !content.includes(0)) {
    try { new TextDecoder("utf-8", { fatal: true }).decode(content); validText = true; } catch { validText = false; }
  }
  const valid = type === "image/png" ? content.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    : type === "image/jpeg" ? content.length >= 3 && content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff
      : type === "image/webp" ? content.length >= 12 && content.toString("ascii", 0, 4) === "RIFF" && content.toString("ascii", 8, 12) === "WEBP"
        : type === "application/pdf" ? content.subarray(0, 5).toString("ascii") === "%PDF-"
          : type === "text/plain" ? validText
            : false;
  if (!valid) throw new ApiError(400, "ATTACHMENT_CONTENT_INVALID", "The file content does not match the selected file type.");
}
