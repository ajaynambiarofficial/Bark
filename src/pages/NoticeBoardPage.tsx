import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Archive, CalendarClock, Check, ChevronDown, ChevronUp, CircleAlert, Clock3, ImagePlus, Megaphone, MessageCircle, Plus, Send, Trash2, UploadCloud } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { dataSources } from "../config/data-sources";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";

type NoticeType = "general" | "important" | "reminder";
type Cadence = "once" | "daily" | "weekly";
interface NoticeAttachment { id: string; name: string; size: number; type: string; driveFileId?: string }
interface Notice {
  id: string;
  title: string;
  body: string;
  type: NoticeType;
  cadence: Cadence;
  expiresAt: string;
  createdAt: string;
  createdBy: string;
  author: { id: string; displayName: string };
  acknowledgedByMe: boolean;
  acknowledgementCount: number;
  commentCount: number;
  attachmentMetadata: NoticeAttachment[];
}
interface NoticeComment {
  id: string;
  body: string;
  createdAt: string;
  author: { id: string; displayName: string };
}
interface ApiResult<T> { data: T; error?: { message?: string } }

const apiBase = dataSources.internalApi.baseUrl;
const noticePhotoTypes = ["image/png", "image/jpeg", "image/webp"] as const;
const maxNoticePhotoBytes = 8 * 1024 * 1024;
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { ...init, credentials: "include", headers: { "content-type": "application/json", ...init?.headers } });
  const result = await response.json().catch(() => null) as ApiResult<T> | null;
  if (!response.ok) throw new Error(result?.error?.message ?? "The notice board request failed.");
  return result?.data as T;
}

const typeStyles: Record<NoticeType, { label: string; badge: string; border: string; icon: string }> = {
  important: { label: "Important", badge: "bg-red-100 text-red-800", border: "border-l-red-500", icon: "text-red-600" },
  reminder: { label: "Reminder", badge: "bg-amber-100 text-amber-800", border: "border-l-amber-500", icon: "text-amber-700" },
  general: { label: "Update", badge: "bg-sky-100 text-sky-800", border: "border-l-sky-500", icon: "text-sky-700" },
};
const cadenceLabels: Record<Cadence, string> = { once: "One-time", daily: "Daily update", weekly: "Weekly update" };

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
function defaultExpiry() {
  return localDateTime(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
}
function localDateTime(date: Date) {
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export function NoticeBoardPage() {
  const { employee } = useAuth();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [canPublish, setCanPublish] = useState(false);
  const [comments, setComments] = useState<Record<string, NoticeComment[]>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [showComposer, setShowComposer] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [type, setType] = useState<NoticeType>("general");
  const [cadence, setCadence] = useState<Cadence>("once");
  const [expiresAt, setExpiresAt] = useState(defaultExpiry);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [composerError, setComposerError] = useState("");
  const [photos, setPhotos] = useState<NoticeAttachment[]>([]);
  const [driveReady, setDriveReady] = useState<boolean | null>(null);
  const [uploadingNoticeId, setUploadingNoticeId] = useState<string | null>(null);
  const [retryTarget, setRetryTarget] = useState<{ noticeId: string; attachment: NoticeAttachment } | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const photoFilesRef = useRef(new Map<string, File>());

  const loadNotices = useCallback(async () => {
    setError("");
    try {
      const result = await api<{ notices: Notice[]; canPublish: boolean }>("/notices");
      setNotices(result.notices.map((notice) => ({ ...notice, attachmentMetadata: notice.attachmentMetadata ?? [] })));
      setCanPublish(result.canPublish);
      if (result.canPublish) void api<{ ready: boolean }>("/notices/attachments/status").then((status) => setDriveReady(status.ready)).catch(() => setDriveReady(false));
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load notices."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void loadNotices(); }, [loadNotices]);

  const orderedNotices = useMemo(() => [...notices].sort((a, b) => Number(b.type === "important") - Number(a.type === "important") || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()), [notices]);

  async function uploadNoticePhotos(noticeId: string, queue: NoticeAttachment[]) {
    if (!queue.length || uploadingNoticeId) return;
    setUploadingNoticeId(noticeId);
    let remaining = [...queue];
    try {
      for (const attachment of queue) {
        const file = photoFilesRef.current.get(attachment.id);
        if (!file) throw new Error(`Choose ${attachment.name} again to retry the upload.`);
        const uploaded = await api<NoticeAttachment>(`/notices/${encodeURIComponent(noticeId)}/attachments/${encodeURIComponent(attachment.id)}`, {
          method: "POST",
          headers: { "content-type": file.type, "x-file-name": encodeURIComponent(file.name) },
          body: file,
        });
        setNotices((current) => current.map((notice) => notice.id === noticeId ? { ...notice, attachmentMetadata: notice.attachmentMetadata.map((item) => item.id === uploaded.id ? uploaded : item) } : notice));
        photoFilesRef.current.delete(attachment.id);
        remaining = remaining.filter((item) => item.id !== attachment.id);
      }
    } catch (cause) {
      setError(cause instanceof Error ? `${remaining[0]?.name ?? "Photo"} could not be uploaded: ${cause.message}` : "A photo could not be uploaded. Retry from the notice.");
    } finally { setUploadingNoticeId(null); }
  }

  function selectPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    if (retryTarget) {
      const file = files[0]!;
      const target = retryTarget;
      setRetryTarget(null);
      if (file.name !== target.attachment.name || file.size !== target.attachment.size || file.type !== target.attachment.type) {
        setError(`Choose the original photo ${target.attachment.name} to retry its upload.`);
        return;
      }
      photoFilesRef.current.set(target.attachment.id, file);
      void uploadNoticePhotos(target.noticeId, [target.attachment]);
      return;
    }
    const next: NoticeAttachment[] = [];
    let validationMessage = "";
    for (const file of files) {
      if (!(noticePhotoTypes as readonly string[]).includes(file.type)) { validationMessage = `${file.name} is not a supported photo. Choose a PNG, JPEG, or WEBP image.`; continue; }
      if (!file.size || file.size > maxNoticePhotoBytes) { validationMessage = `${file.name} must be between 1 byte and 8 MB.`; continue; }
      if (photos.length + next.length >= 10) { validationMessage = "A notice can have up to 10 photos."; break; }
      const attachment = { id: crypto.randomUUID(), name: file.name, size: file.size, type: file.type };
      next.push(attachment);
      photoFilesRef.current.set(attachment.id, file);
    }
    if (validationMessage) setComposerError(validationMessage);
    if (next.length) { setComposerError(""); setPhotos((current) => [...current, ...next]); }
  }

  async function createNotice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setComposerError("");
    if (photos.length && driveReady !== true) { setComposerError("Google Drive storage is not connected. Ask an administrator to reconnect the shared Google account from Team Email before adding photos."); return; }
    try {
      const photosToUpload = [...photos];
      const notice = await api<Notice>("/notices", { method: "POST", body: JSON.stringify({ title, body, type, cadence, expiresAt: new Date(expiresAt).toISOString(), attachments: photosToUpload }) });
      const normalizedNotice = { ...notice, attachmentMetadata: notice.attachmentMetadata ?? photosToUpload };
      setNotices((current) => [normalizedNotice, ...current]); setTitle(""); setBody(""); setType("general"); setCadence("once"); setExpiresAt(defaultExpiry()); setPhotos([]); setShowComposer(false);
      if (photosToUpload.length) await uploadNoticePhotos(notice.id, photosToUpload);
    } catch (cause) { setComposerError(cause instanceof Error ? cause.message : "Could not publish the notice."); }
  }

  async function acknowledge(notice: Notice) {
    setBusyId(notice.id);
    try {
      const result = await api<{ acknowledged: boolean; acknowledgementCount: number }>(`/notices/${notice.id}/acknowledge`, { method: "POST", body: "{}" });
      setNotices((current) => current.map((item) => item.id === notice.id ? { ...item, acknowledgedByMe: true, acknowledgementCount: result.acknowledgementCount } : item));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not acknowledge this notice."); }
    finally { setBusyId(null); }
  }

  async function toggleComments(notice: Notice) {
    const opening = !expanded[notice.id];
    setExpanded((current) => ({ ...current, [notice.id]: opening }));
    if (opening && !comments[notice.id]) {
      try { const loaded = await api<NoticeComment[]>(`/notices/${notice.id}/comments`); setComments((current) => ({ ...current, [notice.id]: loaded })); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load comments."); }
    }
  }

  async function addComment(notice: Notice) {
    const text = (commentDrafts[notice.id] ?? "").trim();
    if (!text) return;
    setBusyId(notice.id);
    try {
      const comment = await api<NoticeComment>(`/notices/${notice.id}/comments`, { method: "POST", body: JSON.stringify({ body: text }) });
      setComments((current) => ({ ...current, [notice.id]: [...(current[notice.id] ?? []), comment] }));
      setNotices((current) => current.map((item) => item.id === notice.id ? { ...item, commentCount: item.commentCount + 1 } : item));
      setCommentDrafts((current) => ({ ...current, [notice.id]: "" }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not add the comment."); }
    finally { setBusyId(null); }
  }

  async function archive(notice: Notice) {
    if (!window.confirm(`Archive “${notice.title}”?`)) return;
    setBusyId(notice.id);
    try { await api(`/notices/${notice.id}/archive`, { method: "POST", body: "{}" }); setNotices((current) => current.filter((item) => item.id !== notice.id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not archive this notice."); }
    finally { setBusyId(null); }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Team" title="Notice Board" description="Company-wide notices, updates, and team acknowledgements." />
      <input ref={photoInputRef} type="file" accept={noticePhotoTypes.join(",")} multiple className="sr-only" aria-label="Choose notice photos" onChange={selectPhotos} />
      {canPublish && <div className="flex justify-end"><Button onClick={() => { setShowComposer((value) => !value); setComposerError(""); }} icon={<Plus size={17} />}>{showComposer ? "Close" : "New notice"}</Button></div>}
      {showComposer && canPublish && <Card className="p-5 sm:p-6">
        <form className="space-y-4" onSubmit={createNotice}>
          <div><h2 className="text-lg font-semibold text-primary">Create a notice</h2><p className="mt-1 text-sm text-secondary">Notices are visible to the whole team until they expire or are archived.</p></div>
          <label className="block text-sm font-medium text-primary">Title<input required minLength={3} maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1.5 min-h-10 w-full rounded-lg border border-default bg-app px-3 text-sm" placeholder="What does the team need to know?" /></label>
          <label className="block text-sm font-medium text-primary">Message<textarea required maxLength={10000} rows={4} value={body} onChange={(event) => setBody(event.target.value)} className="mt-1.5 w-full rounded-lg border border-default bg-app px-3 py-2 text-sm" placeholder="Add the details agents need." /></label>
          <div className="rounded-[var(--radius-md)] border border-default p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-medium text-primary">Photos</p><p className="mt-0.5 text-xs text-secondary">Stored privately in Bark’s Google Drive. PNG, JPEG, or WEBP; up to 8 MB each.</p></div><Button type="button" variant="secondary" disabled={photos.length >= 10} onClick={() => { setRetryTarget(null); photoInputRef.current?.click(); }} icon={<ImagePlus size={15} />}>Add photos</Button></div>
            {photos.length > 0 && driveReady === false && <p role="status" className="mt-3 rounded-lg border border-warning-border bg-warning-soft p-3 text-sm text-warning">Google Drive storage is disconnected. An administrator must reconnect the shared account from Team Email before these photos can be published.</p>}
            {photos.length > 0 && driveReady === null && <p role="status" className="mt-3 text-xs text-muted">Checking Google Drive connection…</p>}
            {photos.length > 0 && <ul className="mt-3 space-y-2">{photos.map((photo) => <li key={photo.id} className="flex items-center justify-between gap-3 rounded-lg bg-subtle px-3 py-2"><span className="flex min-w-0 items-center gap-2"><ImagePlus size={15} className="shrink-0 text-brand" aria-hidden="true" /><span className="min-w-0"><span className="block truncate text-sm font-medium text-primary">{photo.name}</span><span className="text-xs text-muted">{Math.ceil(photo.size / 1024)} KB · ready to upload</span></span></span><button type="button" onClick={() => { photoFilesRef.current.delete(photo.id); setPhotos((current) => current.filter((item) => item.id !== photo.id)); }} className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover hover:text-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" aria-label={`Remove ${photo.name}`}><Trash2 size={15} /></button></li>)}</ul>}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="text-sm font-medium text-primary">Type<select value={type} onChange={(event) => setType(event.target.value as NoticeType)} className="mt-1.5 min-h-10 w-full rounded-lg border border-default bg-app px-3 text-sm"><option value="general">Update · blue</option><option value="reminder">Reminder · amber</option><option value="important">Important · red</option></select></label>
            <label className="text-sm font-medium text-primary">Update schedule<select value={cadence} onChange={(event) => setCadence(event.target.value as Cadence)} className="mt-1.5 min-h-10 w-full rounded-lg border border-default bg-app px-3 text-sm"><option value="once">One-time</option><option value="daily">Daily update</option><option value="weekly">Weekly update</option></select></label>
            <label className="text-sm font-medium text-primary">Expires at<input type="datetime-local" required min={localDateTime(new Date())} value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} className="mt-1.5 min-h-10 w-full rounded-lg border border-default bg-app px-3 text-sm" /></label>
          </div>
          {composerError && <p role="alert" className="text-sm text-error">{composerError}</p>}
          <div className="flex justify-end"><Button type="submit" icon={<Send size={16} />}>Publish notice</Button></div>
        </form>
      </Card>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {loading ? <Card className="p-8 text-center text-sm text-secondary">Loading notices…</Card> : orderedNotices.length === 0 ? <Card className="flex min-h-64 flex-col items-center justify-center p-8 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand-strong"><Megaphone size={22} aria-hidden="true" /></span>
        <h2 className="mt-4 text-base font-semibold text-primary">No active notices</h2>
        <p className="mt-1 max-w-md text-sm leading-6 text-secondary">New company announcements and team updates will appear here.</p>
      </Card> : <div className="space-y-4">{orderedNotices.map((notice) => {
        const style = typeStyles[notice.type];
        const mayArchive = canPublish || notice.createdBy === employee?.id;
        const attachments = notice.attachmentMetadata ?? [];
        const photosInDrive = attachments.filter((attachment) => Boolean(attachment.driveFileId));
        const waitingForUpload = attachments.filter((attachment) => !attachment.driveFileId);
        const retryableFromThisPage = waitingForUpload.filter((attachment) => photoFilesRef.current.has(attachment.id));
        return <Card key={notice.id} id={notice.id} className={`overflow-hidden border-l-4 ${style.border}`}>
          <article className="p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="mb-2 flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${style.badge}`}>{notice.type === "important" && <CircleAlert className="mr-1 inline" size={13} />}{style.label}</span><span className="rounded-full bg-subtle px-2.5 py-1 text-xs font-medium text-secondary">{cadenceLabels[notice.cadence]}</span></div>
                <h2 className="text-lg font-semibold text-primary">{notice.title}</h2>
              </div>
              {mayArchive && <Button variant="ghost" disabled={busyId === notice.id} onClick={() => void archive(notice)} icon={<Archive size={16} />}>Archive</Button>}
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-primary">{notice.body}</p>
            {photosInDrive.length > 0 && <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label={`Photos attached to ${notice.title}`}>
              {photosInDrive.map((photo) => {
                const url = `${apiBase}/notices/${encodeURIComponent(notice.id)}/attachments/${encodeURIComponent(photo.id)}`;
                return <a key={photo.id} href={url} target="_blank" rel="noreferrer" className="group overflow-hidden rounded-xl border border-default bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                  <img src={url} alt={photo.name} loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]" />
                  <span className="block truncate px-2.5 py-2 text-xs text-secondary">{photo.name}</span>
                </a>;
              })}
            </div>}
            {waitingForUpload.length > 0 && <div className="mt-4 rounded-[var(--radius-md)] border border-info-border bg-info-soft p-3">
              <p className="text-sm font-semibold text-info">Photos waiting to finish uploading</p>
              <ul className="mt-2 space-y-2">{waitingForUpload.map((photo) => <li key={photo.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{photo.name}</span>
                {retryableFromThisPage.includes(photo)
                  ? <Button type="button" variant="secondary" disabled={uploadingNoticeId === notice.id} onClick={() => void uploadNoticePhotos(notice.id, [photo])} icon={<UploadCloud size={15} />}>{uploadingNoticeId === notice.id ? "Uploading…" : "Retry upload"}</Button>
                  : <Button type="button" variant="secondary" disabled={uploadingNoticeId === notice.id} onClick={() => { setRetryTarget({ noticeId: notice.id, attachment: photo }); photoInputRef.current?.click(); }} icon={<UploadCloud size={15} />}>Choose photo to retry</Button>}
              </li>)}</ul>
              <p className="mt-2 text-xs text-secondary">Choose the same photo again if Bark was reloaded before the upload finished.</p>
            </div>}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-secondary">
              <span className={`inline-flex items-center gap-1.5 font-medium ${style.icon}`}><Megaphone size={14} />Posted by {notice.author.displayName}</span>
              <span className="inline-flex items-center gap-1.5"><Clock3 size={14} />Posted {formatDate(notice.createdAt)}</span>
              <span className="inline-flex items-center gap-1.5"><CalendarClock size={14} />Expires {formatDate(notice.expiresAt)}</span>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-default pt-4">
              <Button variant={notice.acknowledgedByMe ? "secondary" : "primary"} disabled={notice.acknowledgedByMe || busyId === notice.id} onClick={() => void acknowledge(notice)} icon={<Check size={16} />}>{notice.acknowledgedByMe ? "Acknowledged" : "Acknowledge"}</Button>
              <span className="text-xs text-secondary">{notice.acknowledgementCount} acknowledged</span>
              <Button variant="ghost" className="ml-auto" onClick={() => void toggleComments(notice)} icon={<MessageCircle size={16} />}>{notice.commentCount} comments{expanded[notice.id] ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</Button>
            </div>
            {expanded[notice.id] && <section className="mt-4 space-y-3 border-t border-default pt-4" aria-label={`Comments on ${notice.title}`}>
              {(comments[notice.id] ?? []).length === 0 ? <p className="text-sm text-secondary">No comments yet.</p> : <ul className="space-y-3">{(comments[notice.id] ?? []).map((comment) => <li key={comment.id} className="rounded-lg bg-app px-3 py-2.5"><p className="whitespace-pre-wrap text-sm text-primary">{comment.body}</p><p className="mt-1 text-xs text-secondary">{comment.author.displayName} · {formatDate(comment.createdAt)}</p></li>)}</ul>}
              <div className="flex gap-2"><input aria-label="Write a comment" maxLength={3000} value={commentDrafts[notice.id] ?? ""} onChange={(event) => setCommentDrafts((current) => ({ ...current, [notice.id]: event.target.value }))} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void addComment(notice); } }} className="min-h-10 min-w-0 flex-1 rounded-lg border border-default bg-app px-3 text-sm" placeholder="Add a comment…" /><Button disabled={!commentDrafts[notice.id]?.trim() || busyId === notice.id} onClick={() => void addComment(notice)} icon={<Send size={15} />}>Comment</Button></div>
            </section>}
          </article>
        </Card>;
      })}</div>}
    </div>
  );
}
