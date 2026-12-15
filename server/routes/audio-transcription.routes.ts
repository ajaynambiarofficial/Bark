import express, { Router } from "express";
import { basename, extname } from "node:path";
import { env } from "../config/env.js";
import { ApiError } from "../lib/errors.js";

const router = Router();
const maxAudioBytes = 25 * 1024 * 1024;
const audioTypes: Record<string, string> = {
  ".flac": "audio/flac",
  ".mp3": "audio/mpeg",
  ".mp4": "audio/mp4",
  ".mpeg": "audio/mpeg",
  ".mpga": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".webm": "audio/webm",
};

function requireAudioManager(request: express.Request, _response: express.Response, next: express.NextFunction) {
  const allowedRoles = new Set(["sales-manager", "clinic-manager", "zonal-head", "central-management", "system-administrator", "god"]);
  if (!request.auth || !allowedRoles.has(request.auth.roleKey)) return next(new ApiError(403, "AUDIO_TRANSCRIPTION_DENIED", "Audio transcription is available to managers and administrators."));
  next();
}

const parseAudio = express.raw({ type: "audio/*", limit: maxAudioBytes });

router.post("/", requireAudioManager, (request, response, next) => {
  parseAudio(request, response, (error) => {
    if (!error) return next();
    if ((error as { type?: string }).type === "entity.too.large") return next(new ApiError(413, "AUDIO_FILE_TOO_LARGE", "Choose an audio file smaller than 25 MB."));
    next(error);
  });
}, async (request, response) => {
  if (!env.OPENAI_API_KEY) throw new ApiError(503, "TRANSCRIPTION_NOT_CONFIGURED", "Audio transcription is not configured. Set OPENAI_API_KEY on the server first.");
  if (!Buffer.isBuffer(request.body) || request.body.length === 0) throw new ApiError(400, "AUDIO_FILE_REQUIRED", "Choose an audio file to transcribe.");

  const encodedName = request.header("x-file-name") ?? "audio-upload";
  let decodedName = encodedName;
  try { decodedName = decodeURIComponent(encodedName); } catch { /* Keep the encoded name if the header is malformed. */ }
  const fileName = basename(decodedName.replace(/\\/g, "/")).replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 255) || "audio-upload";
  const mimeType = audioTypes[extname(fileName).toLowerCase()];
  if (!mimeType) throw new ApiError(400, "UNSUPPORTED_AUDIO_FORMAT", "Choose an MP3, MP4, M4A, MPEG, MPGA, FLAC, OGG, WAV, or WEBM audio file.");
  if (request.body.length > maxAudioBytes) throw new ApiError(413, "AUDIO_FILE_TOO_LARGE", "Choose an audio file smaller than 25 MB.");

  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(request.body)], { type: mimeType }), fileName);
  form.append("model", "gpt-transcribe");
  form.append("response_format", "json");

  let providerResponse: Response;
  try {
    providerResponse = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` },
      body: form,
    });
  } catch {
    throw new ApiError(502, "TRANSCRIPTION_PROVIDER_UNAVAILABLE", "The transcription service could not be reached. Try again shortly.");
  }
  if (!providerResponse.ok) throw new ApiError(502, "TRANSCRIPTION_FAILED", "The audio could not be transcribed. Check the file and try again.");

  const result = await providerResponse.json() as { text?: unknown };
  if (typeof result.text !== "string" || !result.text.trim()) throw new ApiError(502, "TRANSCRIPTION_EMPTY", "No speech was detected in this audio file.");
  response.json({ data: { fileName, transcript: result.text.trim() } });
});

export { router as audioTranscriptionRouter };
