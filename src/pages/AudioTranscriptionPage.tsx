import { useRef, useState } from "react";
import { AudioLines, Check, Clipboard, FileAudio, LoaderCircle, Trash2, UploadCloud } from "lucide-react";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";

interface TranscriptionResult {
  fileName: string;
  transcript: string;
}

const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";
const maxFileBytes = 25 * 1024 * 1024;
const supportedTypes = ".flac,.mp3,.mp4,.mpeg,.mpga,.m4a,.ogg,.wav,.webm";
const mimeTypes: Record<string, string> = {
  flac: "audio/flac", mp3: "audio/mpeg", mp4: "audio/mp4", mpeg: "audio/mpeg", mpga: "audio/mpeg",
  m4a: "audio/mp4", ogg: "audio/ogg", wav: "audio/wav", webm: "audio/webm",
};

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AudioTranscriptionPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<TranscriptionResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const chooseFile = (candidate?: File) => {
    setError("");
    setCopied(false);
    setResult(null);
    if (!candidate) return;
    if (!mimeTypes[candidate.name.split(".").pop()?.toLowerCase() ?? ""]) {
      setFile(null);
      setError("Choose an MP3, MP4, M4A, MPEG, MPGA, FLAC, OGG, WAV, or WEBM file.");
      return;
    }
    if (candidate.size > maxFileBytes) {
      setFile(null);
      setError("Choose an audio file smaller than 25 MB.");
      return;
    }
    setFile(candidate);
  };

  const transcribe = async () => {
    if (!file || pending) return;
    setPending(true);
    setError("");
    setResult(null);
    try {
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
      const response = await fetch(`${apiBase}/audio-transcriptions`, {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": mimeTypes[extension]!,
          "x-file-name": encodeURIComponent(file.name),
        },
        body: file,
      });
      const payload = await response.json().catch(() => null) as { data?: TranscriptionResult; error?: { message?: string } } | null;
      if (!response.ok) throw new Error(payload?.error?.message ?? "The audio could not be transcribed.");
      if (!payload?.data?.transcript) throw new Error("The transcription service returned an empty transcript.");
      setResult(payload.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The audio could not be transcribed. Try again.");
    } finally {
      setPending(false);
    }
  };

  const copyTranscript = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.transcript);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy the transcript. Select the text and copy it manually.");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Manager tools" title="Audio transcription" description="Upload a recording to create a text transcript." />
      <Card className="p-5 sm:p-7">
        <div className="mx-auto max-w-3xl space-y-5">
          <div>
            <h2 className="text-base font-semibold text-primary">Upload audio</h2>
            <p className="mt-1 text-sm leading-5 text-secondary">Supported: MP3, MP4, M4A, MPEG, MPGA, FLAC, OGG, WAV, and WEBM · up to 25 MB.</p>
          </div>

          <input
            ref={inputRef}
            type="file"
            accept={supportedTypes}
            className="sr-only"
            aria-label="Choose an audio file"
            onChange={(event) => chooseFile(event.currentTarget.files?.[0])}
          />
          {!file ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex min-h-48 w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-default bg-subtle/40 px-5 py-8 text-center transition-colors hover:border-brand hover:bg-brand-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <span className="mb-3 grid size-12 place-items-center rounded-full bg-brand-soft text-brand-strong"><UploadCloud size={22} aria-hidden="true" /></span>
              <span className="text-sm font-semibold text-primary">Choose an audio file</span>
              <span className="mt-1 text-xs text-muted">Select a file from this device</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-default bg-subtle/40 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-strong"><FileAudio size={19} aria-hidden="true" /></span>
                <span className="min-w-0"><span className="block truncate text-sm font-semibold text-primary">{file.name}</span><span className="text-xs text-muted">{formatSize(file.size)}</span></span>
              </div>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => { setFile(null); setResult(null); if (inputRef.current) inputRef.current.value = ""; }} icon={<Trash2 size={15} />}>Remove</Button>
            </div>
          )}

          {error && <p role="alert" className="rounded-lg border border-error-border bg-error-soft px-3 py-2.5 text-sm text-error">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" disabled={!file || pending} onClick={() => void transcribe()} icon={pending ? <LoaderCircle size={16} className="animate-spin" /> : <AudioLines size={16} />}>
              {pending ? "Transcribing…" : "Transcribe audio"}
            </Button>
            <p className="text-xs text-muted">Audio is sent to OpenAI for transcription and is not stored by Bark. Upload only recordings you are authorized to process.</p>
          </div>
        </div>
      </Card>

      {result && <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default px-5 py-4">
          <div><h2 className="text-base font-semibold text-primary">Transcript</h2><p className="mt-0.5 truncate text-xs text-muted">{result.fileName}</p></div>
          <Button type="button" variant="secondary" onClick={() => void copyTranscript()} icon={copied ? <Check size={15} /> : <Clipboard size={15} />}>{copied ? "Copied" : "Copy transcript"}</Button>
        </div>
        <div className="whitespace-pre-wrap px-5 py-4 text-sm leading-6 text-primary">{result.transcript}</div>
      </Card>}
    </div>
  );
}
