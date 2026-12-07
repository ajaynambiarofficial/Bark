import { ArrowLeft, ArrowRightLeft, Bell, CheckCircle2, Clock3, Eye, EyeOff, FileText, ImagePlus, MessageSquare, Paperclip, Printer, RotateCcw, ShieldAlert, Trash2, TrendingUp, UploadCloud, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import { useAuth } from "../../auth/AuthContext";
import { profileAvatarUrl } from "../../auth/avatar";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { categoryDefinitions, statusTransitions } from "./escalation.config";
import { escalationAttachmentService, escalationService } from "./escalation.service";
import { dataSources } from "../../config/data-sources";
import { canComment, canIncreaseTier, canTransfer, canTransitionStatus } from "./escalation.permissions";
import type { AttachmentMetadata, CommentVisibility, Escalation, EscalationActivity, EscalationStatus } from "./escalation.types";
import { maskCustomerPhone } from "./escalation.types";
import { Modal, PriorityBadge, SlaIndicator, StatusBadge, TierBadge, fieldClass, labelClass } from "./EscalationUi";
import { acceptedAttachmentTypes, MAX_ATTACHMENT_BYTES } from "./escalation.config";

type DialogState = "comment" | "transfer" | "tier" | "resolve" | "reopen" | null;
interface PendingCommentImage extends AttachmentMetadata { previewUrl: string }

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function printEscalation(item: Escalation) {
  const originalTitle = document.title;
  document.title = `${item.reference ?? "Escalation"} - Bark by Supertails`;
  window.print();
  window.setTimeout(() => { document.title = originalTitle; }, 1000);
}

const activityLabels: Record<EscalationActivity["type"], string> = {
  created: "Escalation created", "owner-assigned": "Owner assigned", "owner-transferred": "Ownership transferred",
  "status-changed": "Status changed", "tier-increased": "Tier increased", "comment-added": "Comment added",
  "resolution-submitted": "Resolution submitted", reopened: "Case reopened", "notification-created": "Mock notification recorded",
};

export function EscalationDetailPage() {
  const { escalationId = "" } = useParams();
  const { employee } = useAuth();
  const [item, setItem] = useState<Escalation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const visibility: CommentVisibility = "shared";
  const [commentImages, setCommentImages] = useState<PendingCommentImage[]>([]);
  const [commentPhotoBusyId, setCommentPhotoBusyId] = useState<string | null>(null);
  const [retryCommentTarget, setRetryCommentTarget] = useState<{ commentId: string; attachment: AttachmentMetadata } | null>(null);
  const [ownerId, setOwnerId] = useState("");
  const [showCustomerPhone, setShowCustomerPhone] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentMetadata[]>([]);
  const [uploadingAttachments, setUploadingAttachments] = useState(false);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const commentImageInputRef = useRef<HTMLInputElement>(null);
  const retryCommentInputRef = useRef<HTMLInputElement>(null);
  const pendingFilesRef = useRef(new Map<string, File>());
  const commentFilesRef = useRef(new Map<string, File>());

  useEffect(() => {
    if (!employee) return;
    let active = true;
    setLoading(true);
    void escalationService.getEscalationById(escalationId, employee).then((result) => { if (active) setItem(result); }).catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "Could not load this escalation."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [employee, escalationId]);

  const [owners, setOwners] = useState<import("../../types/auth").Employee[]>([]);
  useEffect(() => { let active = true; void Promise.resolve(escalationService.getEligibleOwners()).then((rows) => { if (active) setOwners(rows); }).catch(() => undefined); return () => { active = false; }; }, []);
  if (!employee) return null;
  if (loading) return <div className="space-y-4" aria-label="Loading escalation"><div className="h-24 animate-pulse rounded-[var(--radius-lg)] bg-subtle motion-reduce:animate-none" /><div className="h-80 animate-pulse rounded-[var(--radius-lg)] bg-subtle motion-reduce:animate-none" /></div>;
  if (error || !item) return <Card className="mx-auto max-w-2xl p-8 text-center"><ShieldAlert size={32} className="mx-auto text-error" /><h1 className="mt-4 text-xl font-semibold text-primary">Escalation unavailable</h1><p className="mt-2 text-sm text-secondary">{error ?? "This escalation could not be found."}</p><Link to="/escalations" className="mt-5 inline-flex min-h-10 items-center justify-center rounded-[var(--radius-control)] border border-default bg-elevated px-4 text-sm font-semibold text-primary hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">Return to Escalations</Link></Card>;

  const refresh = (updated: Escalation) => { setItem(updated); setActionError(null); setDialog(null); setReason(""); setComment(""); setOwnerId(""); };
  const runStatus = async (target: EscalationStatus, note?: string) => {
    setPending(true); setActionError(null);
    try { refresh(await escalationService.updateEscalationStatus(item.id, target, employee, note)); }
    catch (caught) { setActionError(caught instanceof Error ? caught.message : "The status could not be updated."); }
    finally { setPending(false); }
  };
  const submitDialog = async () => {
    setPending(true); setActionError(null);
    try {
      if (dialog === "comment") {
        const imagesToUpload = [...commentImages];
        const created = await escalationService.addEscalationComment(item.id, comment, visibility, employee, imagesToUpload.map(({ previewUrl: _previewUrl, ...metadata }) => metadata));
        const createdComment = created.comments.find((entry) => imagesToUpload.length ? entry.attachments.some((attachment) => attachment.id === imagesToUpload[0]!.id) : entry.author.id === employee.id && entry.body === comment.trim());
        setItem(created); setDialog(null); setComment(""); setActionError(null);
        for (const image of imagesToUpload) URL.revokeObjectURL(image.previewUrl);
        setCommentImages([]);
        if (createdComment && imagesToUpload.length) {
          for (const image of imagesToUpload) {
            const file = commentFilesRef.current.get(image.id);
            if (!file) continue;
            try {
              const uploaded = await escalationAttachmentService.uploadCommentAttachment(item.id, createdComment.id, image, file);
              commentFilesRef.current.delete(image.id);
              setItem((current) => current ? { ...current, comments: current.comments.map((entry) => entry.id === createdComment.id ? { ...entry, attachments: entry.attachments.map((attachment) => attachment.id === uploaded.id ? uploaded : attachment) } : entry) } : current);
            } catch (cause) {
              setActionError(cause instanceof Error ? `${image.name} could not be uploaded: ${cause.message}` : `${image.name} could not be uploaded. Choose it again to retry.`);
            }
          }
        }
        commentFilesRef.current.clear();
        return;
      }
      if (dialog === "transfer") refresh(await escalationService.transferEscalationOwnership(item.id, ownerId, reason, employee));
      if (dialog === "tier" && item.tier < 3) refresh(await escalationService.escalateTier(item.id, (item.tier + 1) as 2 | 3, reason, employee));
      if (dialog === "resolve") await runStatus("Resolved", reason);
      if (dialog === "reopen") await runStatus("Reopened", reason);
    } catch (caught) { setActionError(caught instanceof Error ? caught.message : "The action could not be completed."); }
    finally { setPending(false); }
  };

  const selectCommentImages = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const next: PendingCommentImage[] = [];
    let message = "";
    for (const file of files) {
      if (!(file.type === "image/png" || file.type === "image/jpeg" || file.type === "image/webp")) { message = `${file.name} is not a supported image. Choose PNG, JPEG, or WEBP.`; continue; }
      if (!file.size || file.size > MAX_ATTACHMENT_BYTES) { message = `${file.name} must be between 1 byte and 8 MB.`; continue; }
      if (commentImages.length + next.length >= 5) { message = "A comment can include up to 5 images."; break; }
      const image = { id: crypto.randomUUID(), name: file.name, size: file.size, type: file.type, previewUrl: URL.createObjectURL(file) };
      next.push(image);
      commentFilesRef.current.set(image.id, file);
    }
    if (message) setActionError(message);
    if (next.length) { setActionError(null); setCommentImages((current) => [...current, ...next]); }
  };

  const clearCommentDraft = () => {
    for (const image of commentImages) URL.revokeObjectURL(image.previewUrl);
    setCommentImages([]); commentFilesRef.current.clear(); setComment(""); setActionError(null); setDialog(null);
  };

  const uploadRetryCommentPhoto = async (commentId: string, attachment: AttachmentMetadata, file: File) => {
    setCommentPhotoBusyId(attachment.id); setActionError(null);
    try {
      const uploaded = await escalationAttachmentService.uploadCommentAttachment(item.id, commentId, attachment, file);
      commentFilesRef.current.delete(attachment.id);
      setItem((current) => current ? { ...current, comments: current.comments.map((entry) => entry.id === commentId ? { ...entry, attachments: entry.attachments.map((photo) => photo.id === uploaded.id ? uploaded : photo) } : entry) } : current);
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : "The image could not be uploaded. Choose it again to retry."); }
    finally { setCommentPhotoBusyId(null); }
  };

  const selectRetryCommentImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    const target = retryCommentTarget;
    setRetryCommentTarget(null);
    if (!file || !target) return;
    if (file.name !== target.attachment.name || file.size !== target.attachment.size || file.type !== target.attachment.type) {
      setActionError(`Choose the original image ${target.attachment.name} to retry its upload.`);
      return;
    }
    commentFilesRef.current.set(target.attachment.id, file);
    void uploadRetryCommentPhoto(target.commentId, target.attachment, file);
  };

  const nextStatuses = statusTransitions[item.status];
  const canAddAttachments = item.reporter.id === employee.id || item.accountableOwner.id === employee.id || canTransfer(employee, item);
  const uploadAttachments = async (queue: AttachmentMetadata[]) => {
    if (!queue.length || uploadingAttachments) return;
    setUploadingAttachments(true);
    setActionError(null);
    const remaining = [...queue];
    try {
      while (remaining.length) {
        const attachment = remaining[0]!;
        const file = pendingFilesRef.current.get(attachment.id);
        if (!file) throw new Error(`Choose ${attachment.name} again to retry the upload.`);
        const uploaded = await escalationAttachmentService.uploadAttachment(item.id, attachment, file);
        setItem((current) => current ? { ...current, attachments: [...current.attachments.filter((entry) => entry.id !== uploaded.id), uploaded], updatedAt: new Date().toISOString() } : current);
        pendingFilesRef.current.delete(attachment.id);
        remaining.shift();
        setPendingAttachments([...remaining]);
      }
    } catch (caught) {
      setPendingAttachments([...remaining]);
      setActionError(caught instanceof Error ? caught.message : "The attachment could not be uploaded. Retry the upload.");
    } finally { setUploadingAttachments(false); }
  };
  const selectAttachments = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    const next: AttachmentMetadata[] = [];
    let validationMessage = "";
    for (const file of files) {
      if (!acceptedAttachmentTypes.includes(file.type)) { validationMessage = `${file.name} is not a supported image or document.`; continue; }
      if (!file.size || file.size > MAX_ATTACHMENT_BYTES) { validationMessage = `${file.name} must be between 1 byte and 8 MB.`; continue; }
      if (item.attachments.length + pendingAttachments.length + next.length >= 10) { validationMessage = "An issue can have up to 10 attachments."; break; }
      const id = crypto.randomUUID();
      next.push({ id, name: file.name, size: file.size, type: file.type });
      pendingFilesRef.current.set(id, file);
    }
    if (validationMessage) setActionError(validationMessage);
    if (next.length) {
      setPendingAttachments((current) => [...current, ...next]);
      void uploadAttachments([...pendingAttachments, ...next]);
    }
  };
  return (
    <div className="space-y-6">
      <input ref={commentImageInputRef} type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only" aria-label="Choose images to attach to your comment" onChange={selectCommentImages} />
      <input ref={retryCommentInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose original comment photo to retry" onChange={selectRetryCommentImage} />
      <Link to="/escalations" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><ArrowLeft size={17} />Back to Escalations</Link>
      <header className="flex flex-col gap-5 rounded-[var(--radius-lg)] border border-default bg-surface p-5 shadow-[var(--shadow-card)] sm:p-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0"><p className="text-xs font-semibold tracking-wide text-brand uppercase">{item.reference ?? item.id}</p><h1 className="mt-2 text-2xl font-semibold tracking-tight text-primary sm:text-3xl">{item.title}</h1><div className="mt-4 flex flex-wrap gap-2"><StatusBadge status={item.status} /><PriorityBadge priority={item.priority} /><TierBadge tier={item.tier} /><span className="inline-flex items-center rounded-full border border-default px-2.5 py-1"><SlaIndicator item={item} /></span></div></div>
        <div className="flex max-w-xl flex-wrap gap-2">
          <Button variant="secondary" icon={<Printer size={16} />} onClick={() => printEscalation(item)} className="print:hidden">Download PDF</Button>
          {canComment(employee, item) && <Button variant="secondary" icon={<MessageSquare size={16} />} onClick={() => setDialog("comment")}>Add Comment</Button>}
          {canTransfer(employee, item) && <Button variant="secondary" icon={<ArrowRightLeft size={16} />} onClick={() => setDialog("transfer")}>Transfer Ownership</Button>}
          {item.tier < 3 && canIncreaseTier(employee, item, (item.tier + 1) as 2 | 3) && <Button variant="secondary" icon={<TrendingUp size={16} />} onClick={() => setDialog("tier")}>Escalate Tier</Button>}
          {nextStatuses.includes("In Progress") && canTransitionStatus(employee, item, "In Progress") && <Button onClick={() => void runStatus("In Progress")} disabled={pending}>{item.status === "Awaiting Response" ? "Resume Work" : "Start Working"}</Button>}
          {nextStatuses.includes("Awaiting Response") && canTransitionStatus(employee, item, "Awaiting Response") && <Button variant="secondary" icon={<Clock3 size={16} />} onClick={() => void runStatus("Awaiting Response")} disabled={pending}>Mark Awaiting Response</Button>}
          {nextStatuses.includes("Resolved") && canTransitionStatus(employee, item, "Resolved") && <Button icon={<CheckCircle2 size={16} />} onClick={() => setDialog("resolve")}>Resolve</Button>}
          {nextStatuses.includes("Closed") && canTransitionStatus(employee, item, "Closed") && <Button onClick={() => void runStatus("Closed")} disabled={pending}>Close</Button>}
          {nextStatuses.includes("Reopened") && canTransitionStatus(employee, item, "Reopened") && <Button variant="secondary" icon={<RotateCcw size={16} />} onClick={() => setDialog("reopen")}>Reopen</Button>}
        </div>
      </header>
      {actionError && <p role="alert" className="rounded-[var(--radius-md)] border border-error-border bg-error-soft p-4 text-sm text-error">{actionError}</p>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,0.65fr)]">
        <div className="space-y-6">
          <Card className="p-5 sm:p-6"><h2 className="font-semibold text-primary">Issue information</h2><dl className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            <Info term="Reporter" value={item.reporter.displayName} detail={item.reporter.roleLabel} /><Info term="Originating department" value={item.originatingDepartment} /><Info term="Assigned clinic" value={item.clinic ?? "Not applicable"} /><Info term="Responsible department" value={item.responsibleDepartment} /><Info term="Assigned team" value={item.assignedTeam} /><Info term="Accountable owner" value={item.accountableOwner.displayName} detail={item.accountableOwner.roleLabel} /><Info term="Linked ticket ID" value={item.linkedTicketId ?? "Internal issue"} /><Info term="Appointment ID" value={item.appointmentId ?? "Not provided"} /><CustomerPhoneInfo value={item.customerPhone} shown={showCustomerPhone} onToggle={() => setShowCustomerPhone((current) => !current)} /><Info term="Category" value={categoryDefinitions[item.category].name} /><Info term="Channel / Service" value={item.channel ?? item.service ?? item.module ?? "Direct issue"} /><Info term="Issue subtype" value={item.customIssue || item.issueSubtype} /><Info term="Created" value={formatDate(item.createdAt)} /><Info term="Last updated" value={formatDate(item.updatedAt)} /></dl></Card>
          <Card className="p-5 sm:p-6"><h2 className="font-semibold text-primary">Description</h2><p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-secondary">{item.description || "No additional description was supplied."}</p></Card>
          <Card className="p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-primary">Attachments</h2><p className="mt-1 text-xs text-secondary">Files are stored privately in the Bark Google Drive.</p></div>{canAddAttachments && <><input ref={attachmentInputRef} type="file" multiple className="sr-only" accept={acceptedAttachmentTypes.join(",")} onChange={selectAttachments} /><Button type="button" variant="secondary" disabled={uploadingAttachments || item.attachments.length + pendingAttachments.length >= 10} icon={uploadingAttachments ? <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" /> : <Paperclip size={15} />} onClick={() => attachmentInputRef.current?.click()}>{uploadingAttachments ? "Uploading…" : "Add attachments"}</Button></>}</div>{item.attachments.length ? <ul className="mt-4 space-y-3">{item.attachments.map((attachment) => { const url = `${dataSources.internalApi.baseUrl}/escalations/${encodeURIComponent(item.id)}/attachments/${encodeURIComponent(attachment.id)}`; return <li key={attachment.id} className="rounded-[var(--radius-md)] border border-default p-3">{attachment.driveFileId ? <><div className="flex items-center gap-3"><FileText size={18} className="shrink-0 text-muted" /><div className="min-w-0"><a href={url} target="_blank" rel="noreferrer" className="break-all text-sm font-semibold text-brand-strong underline">{attachment.name}</a><p className="text-xs text-muted">{Math.ceil(attachment.size / 1024)} KB · stored privately in Google Drive</p></div></div>{attachment.type.startsWith("image/") && <a href={url} target="_blank" rel="noreferrer" className="mt-3 block"><img src={url} alt={attachment.name} loading="lazy" className="max-h-96 max-w-full rounded-lg border border-default object-contain" /></a>}</> : <div className="flex items-center gap-3"><FileText size={18} className="shrink-0 text-muted" /><div><p className="text-sm font-semibold text-primary">{attachment.name}</p><p className="text-xs text-muted">{Math.ceil(attachment.size / 1024)} KB · file content is unavailable for this older issue</p></div></div>}</li>; })}</ul> : <p className="mt-3 text-sm text-muted">No attachments are recorded.</p>}{pendingAttachments.length > 0 && <div className="mt-4 rounded-[var(--radius-md)] border border-info-border bg-info-soft p-3"><p className="text-sm font-semibold text-info">Uploads waiting to finish</p><ul className="mt-2 space-y-2">{pendingAttachments.map((attachment) => <li key={attachment.id} className="flex items-center justify-between gap-3 text-sm"><span className="truncate">{attachment.name}</span><span className="shrink-0 text-xs">{uploadingAttachments ? "Uploading…" : "Ready to retry"}</span></li>)}</ul>{!uploadingAttachments && <Button type="button" className="mt-3" variant="secondary" onClick={() => void uploadAttachments(pendingAttachments)} icon={<UploadCloud size={15} />}>Retry upload</Button>}</div>}</Card>
          <Card className="p-5 sm:p-6"><h2 className="font-semibold text-primary">Comments</h2>{item.comments.length ? <ul className="mt-4 space-y-4">{item.comments.map((entry) => <li key={entry.id} className="flex gap-3"><Avatar name={entry.author.displayName} size="sm" src={profileAvatarUrl(entry.author.id)} /><div className="min-w-0 flex-1 rounded-[var(--radius-md)] bg-subtle p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-primary">{entry.author.displayName}</p><span className="text-xs text-muted">Visible to everyone with Escalations access · {formatDate(entry.createdAt)}</span></div>{entry.body && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-secondary">{entry.body}</p>}{entry.attachments.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{entry.attachments.map((photo) => {
              const url = `${dataSources.internalApi.baseUrl}/escalations/${encodeURIComponent(item.id)}/comments/${encodeURIComponent(entry.id)}/attachments/${encodeURIComponent(photo.id)}`;
              if (photo.driveFileId || photo.previewDataUrl) return <a key={photo.id} href={photo.previewDataUrl ?? url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-default bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><img src={photo.previewDataUrl ?? url} alt={photo.name} loading="lazy" className="max-h-64 max-w-full object-contain" /><span className="block max-w-64 truncate px-2 py-1.5 text-xs text-muted">{photo.name}</span></a>;
              return <div key={photo.id} className="flex items-center gap-2 rounded-lg border border-info-border bg-info-soft px-3 py-2 text-xs text-info"><ImagePlus size={15} /><span className="max-w-40 truncate">{photo.name}</span><Button type="button" variant="secondary" disabled={commentPhotoBusyId === photo.id} onClick={() => { const file = commentFilesRef.current.get(photo.id); if (file) void uploadRetryCommentPhoto(entry.id, photo, file); else { setRetryCommentTarget({ commentId: entry.id, attachment: photo }); retryCommentInputRef.current?.click(); } }} icon={<UploadCloud size={14} />}>{commentPhotoBusyId === photo.id ? "Uploading…" : "Retry"}</Button></div>;
            })}</div>}</div></li>)}</ul> : <p className="mt-3 text-sm text-muted">No comments yet.</p>}</Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5"><h2 className="font-semibold text-primary">Ownership</h2><div className="mt-4 flex items-center gap-3"><Avatar name={item.accountableOwner.displayName} src={profileAvatarUrl(item.accountableOwner.id)} /><div><p className="font-semibold text-primary">{item.accountableOwner.displayName}</p><p className="text-sm text-secondary">{item.accountableOwner.roleLabel}</p></div></div>{item.requiresAssignment && <p className="mt-4 rounded-[var(--radius-md)] bg-warning-soft p-3 text-sm text-warning">Assigned to the intake custodian and requires review.</p>}<p className="mt-4 text-xs leading-5 text-muted">The owner remains singular. Earlier owners stay visible in the audit history.</p></Card>
          <Card className="p-5"><div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-primary">Activity timeline</h2><span className="text-xs text-muted">{item.activity.length} events</span></div><ol className="mt-5 space-y-0">{item.activity.map((event, index) => <li key={event.id} className="relative flex gap-3 pb-5 last:pb-0">{index < item.activity.length - 1 && <span className="absolute left-[15px] top-8 h-[calc(100%-1.25rem)] w-px bg-default" />}<span className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full ${event.type === "notification-created" ? "bg-info-soft text-info" : "bg-brand-soft text-brand-strong"}`}>{event.type === "notification-created" ? <Bell size={14} /> : <UserRound size={14} />}</span><div className="min-w-0 pt-0.5"><p className="text-sm font-semibold text-primary">{activityLabels[event.type]}</p><p className="mt-0.5 text-xs text-muted">{event.actorName} · {formatDate(event.timestamp)}</p>{(event.previousValue || event.newValue) && <p className="mt-1 text-xs text-secondary">{event.previousValue && <>{event.previousValue} → </>}{event.newValue}</p>}{event.reason && <p className="mt-1 text-xs leading-5 text-secondary">{event.reason}</p>}</div></li>)}</ol></Card>
        </div>
      </div>

      <section className="escalation-print hidden print:block" aria-label="Printable escalation summary">
        <div className="print-brand"><div><p className="print-kicker">BARK / SUPERTAILS</p><p className="print-subtitle">Escalation summary</p></div><p className="print-reference">{item.reference ?? item.id}</p></div>
        <div className="print-title-block"><p className="print-kicker">{categoryDefinitions[item.category].name}</p><h1>{item.title}</h1><div className="print-status-row"><span>{item.status}</span><span>{item.priority} priority</span><span>Tier {item.tier}</span></div></div>
        <dl className="print-grid">
          <PrintInfo term="Reporter" value={`${item.reporter.displayName} · ${item.reporter.roleLabel}`} />
          <PrintInfo term="Accountable owner" value={`${item.accountableOwner.displayName} · ${item.accountableOwner.roleLabel}`} />
          <PrintInfo term="Originating department" value={item.originatingDepartment} />
          <PrintInfo term="Responsible department" value={item.responsibleDepartment} />
          <PrintInfo term="Assigned clinic" value={item.clinic ?? "Not applicable"} />
          <PrintInfo term="Created" value={formatDate(item.createdAt)} />
          <PrintInfo term="Last updated" value={formatDate(item.updatedAt)} />
          <PrintInfo term="Customer phone" value={item.customerPhone ?? "Not applicable"} />
        </dl>
        <PrintSection title="Description"><p>{item.description || "No additional description was supplied."}</p></PrintSection>
        <PrintSection title="Comments">{item.comments.length ? <div className="print-list">{item.comments.map((entry) => <div key={entry.id}><p className="print-item-title">{entry.author.displayName} <span>· Visible to everyone with Escalations access</span></p><p>{entry.body}</p><p className="print-meta">{formatDate(entry.createdAt)}</p></div>)}</div> : <p>No comments yet.</p>}</PrintSection>
        <PrintSection title="Activity history">{item.activity.length ? <div className="print-list">{item.activity.map((event) => <div key={event.id}><p className="print-item-title">{activityLabels[event.type]}</p><p className="print-meta">{event.actorName} · {formatDate(event.timestamp)}</p>{event.reason && <p>{event.reason}</p>}{(event.previousValue || event.newValue) && <p>{event.previousValue && `${event.previousValue} → `}{event.newValue}</p>}</div>)}</div> : <p>No activity recorded.</p>}</PrintSection>
        <p className="print-footer">Generated from Bark by Supertails · {formatDate(new Date().toISOString())}</p>
      </section>

      <Modal open={dialog === "comment"} title="Add comment" description="Comments are visible to everyone with Escalations access." onClose={clearCommentDraft} footer={<><Button variant="secondary" onClick={clearCommentDraft}>Cancel</Button><Button onClick={() => void submitDialog()} disabled={pending || (!comment.trim() && commentImages.length === 0)}>{pending ? "Posting…" : "Post Comment"}</Button></>}>
        <label className="block"><span className={labelClass}>Comment</span><textarea className={`${fieldClass} min-h-28 py-3`} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Add an update for the team" /></label>
        <div className="mt-4"><div className="flex items-center justify-between gap-3"><p className={labelClass}>Images <span className="font-normal text-muted">(up to 5, PNG/JPEG/WEBP, 8 MB each)</span></p><Button type="button" variant="secondary" icon={<ImagePlus size={15} />} disabled={commentImages.length >= 5} onClick={() => commentImageInputRef.current?.click()}>Add images</Button></div>
          {commentImages.length > 0 && <ul className="mt-2 grid gap-2 sm:grid-cols-2">{commentImages.map((image) => <li key={image.id} className="flex items-center gap-2 rounded-lg border border-default bg-surface p-2"><img src={image.previewUrl} alt="" className="size-12 shrink-0 rounded-md object-cover" /><span className="min-w-0 flex-1 truncate text-sm text-secondary">{image.name}</span><button type="button" aria-label={`Remove ${image.name}`} onClick={() => { URL.revokeObjectURL(image.previewUrl); commentFilesRef.current.delete(image.id); setCommentImages((current) => current.filter((entry) => entry.id !== image.id)); }} className="grid size-9 shrink-0 place-items-center rounded-md text-muted hover:bg-hover hover:text-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><Trash2 size={15} /></button></li>)}</ul>}
        </div>
      </Modal>
      <Modal open={dialog === "transfer"} title="Transfer ownership" description="The previous owner remains in the history and as a collaborator." onClose={() => setDialog(null)} footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button onClick={() => void submitDialog()} disabled={pending || !ownerId || !reason.trim()}>{pending ? "Transferring…" : "Confirm Transfer"}</Button></>}><label><span className={labelClass}>New accountable owner</span><select className={fieldClass} value={ownerId} onChange={(event) => setOwnerId(event.target.value)}><option value="">Select eligible owner</option>{owners.filter((owner) => owner.id !== item.accountableOwner.id).map((owner) => <option key={owner.id} value={owner.id}>{owner.displayName} — {owner.roleLabel}</option>)}</select></label><ReasonField value={reason} onChange={setReason} label="Transfer reason" /></Modal>
      <Modal open={dialog === "tier"} title={`Escalate to Tier ${item.tier + 1}`} description="Increasing the tier adds oversight without removing the current owner." onClose={() => setDialog(null)} footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button onClick={() => void submitDialog()} disabled={pending || !reason.trim()}>{pending ? "Escalating…" : "Confirm Tier Increase"}</Button></>}><ReasonField value={reason} onChange={setReason} label="Escalation reason" /></Modal>
      <Modal open={dialog === "resolve"} title="Resolve escalation" description="A resolution note is required and will be added to the audit history." onClose={() => setDialog(null)} footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button onClick={() => void submitDialog()} disabled={pending || !reason.trim()}>{pending ? "Resolving…" : "Resolve"}</Button></>}><ReasonField value={reason} onChange={setReason} label="Resolution note" /></Modal>
      <Modal open={dialog === "reopen"} title="Reopen escalation" description="Explain why additional work is required." onClose={() => setDialog(null)} footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button onClick={() => void submitDialog()} disabled={pending || !reason.trim()}>{pending ? "Reopening…" : "Reopen"}</Button></>}><ReasonField value={reason} onChange={setReason} label="Reopening reason" /></Modal>
      <style>{`@media print {
        @page { margin: 0.6in; }
        body * { visibility: hidden !important; }
        .escalation-print, .escalation-print * { visibility: visible !important; }
        .escalation-print { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; color: #1c2821 !important; font-family: Arial, sans-serif; }
        .print-brand { display: flex; align-items: flex-start; justify-content: space-between; border-bottom: 4px solid #b8f27a; padding: 0 0 14px; }
        .print-kicker { color: #17613f; font-size: 10px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; }
        .print-subtitle, .print-reference, .print-meta { color: #68756d; font-size: 11px; }
        .print-title-block { border-bottom: 1px solid #d8dfd9; padding: 26px 0 20px; }
        .print-title-block h1 { margin: 7px 0 14px; font-size: 26px; line-height: 1.15; }
        .print-status-row { display: flex; gap: 8px; color: #17613f; font-size: 11px; font-weight: 700; text-transform: capitalize; }
        .print-status-row span { border: 1px solid #b8d2c0; border-radius: 999px; padding: 5px 9px; }
        .print-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; border-bottom: 1px solid #d8dfd9; padding: 18px 0; }
        .print-grid dt { color: #68756d; font-size: 10px; font-weight: 700; text-transform: uppercase; }
        .print-grid dd { margin: 4px 0 0; font-size: 12px; font-weight: 600; }
        .print-section { border-bottom: 1px solid #d8dfd9; padding: 18px 0; }
        .print-section h2 { margin: 0 0 9px; color: #17613f; font-size: 13px; }
        .print-section p { margin: 0; font-size: 12px; line-height: 1.55; white-space: pre-wrap; }
        .print-list { display: grid; gap: 12px; }
        .print-list > div { border-left: 3px solid #b8f27a; padding-left: 10px; }
        .print-item-title { font-weight: 700; }
        .print-item-title span { color: #68756d; font-weight: 400; }
        .print-meta { margin-top: 4px !important; }
        .print-footer { margin-top: 22px !important; color: #68756d; font-size: 10px !important; }
      }`}</style>
    </div>
  );
}

function Info({ term, value, detail }: { term: string; value: string; detail?: string | undefined }) {
  return <div><dt className="text-xs font-medium text-muted">{term}</dt><dd className="mt-1 text-sm font-semibold text-primary">{value}</dd>{detail && <p className="mt-0.5 text-xs text-secondary">{detail}</p>}</div>;
}

function CustomerPhoneInfo({ value, shown, onToggle }: { value: string | undefined; shown: boolean; onToggle(): void }) {
  const displayValue = value ? (shown ? value : maskCustomerPhone(value)) : "Not applicable";
  return <div><dt className="text-xs font-medium text-muted">Customer phone</dt><dd className="mt-1 flex items-center gap-2 text-sm font-semibold text-primary"><span>{displayValue}</span>{value && <button type="button" onClick={onToggle} className="inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] text-secondary hover:bg-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" aria-label={shown ? "Hide customer phone number" : "Show customer phone number"} title={shown ? "Hide customer number" : "Show customer number"}>{shown ? <EyeOff size={15} /> : <Eye size={15} />}</button>}</dd></div>;
}

function ReasonField({ value, onChange, label }: { value: string; onChange(value: string): void; label: string }) {
  return <label className="block"><span className={labelClass}>{label} <span className="text-error">*</span></span><textarea className={`${fieldClass} min-h-28 py-3`} value={value} onChange={(event) => onChange(event.target.value)} placeholder="Provide a clear operational reason" /></label>;
}

function PrintInfo({ term, value }: { term: string; value: string }) {
  return <div><dt>{term}</dt><dd>{value}</dd></div>;
}

function PrintSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="print-section"><h2>{title}</h2>{children}</section>;
}
