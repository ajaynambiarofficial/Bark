import { ArrowLeft, CheckCircle2, FileText, Info, Mic, MicOff, Paperclip, ShieldCheck, Trash2, UploadCloud, UserRound } from "lucide-react";
import { useMemo, useRef, useState, useEffect, type DragEvent, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../../auth/AuthContext";
import { mockEmployees } from "../../data/employees";
import { dataSources } from "../../config/data-sources";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { acceptedAttachmentTypes, bugReportCategories, categoryDefinitions, clinics, formatSlaTarget, getSlaPolicy, MAX_ATTACHMENT_BYTES, routingOwnerIds, selectableCategories } from "./escalation.config";
import { escalationAttachmentService, escalationService } from "./escalation.service";
import { canCreateEscalation } from "./escalation.permissions";
import type { AttachmentMetadata, CreateEscalationInput, EscalationCategory, IssueType, ReferenceType } from "./escalation.types";
import { fieldClass, labelClass } from "./EscalationUi";

interface FormState {
  issueType: IssueType;
  referenceType: ReferenceType;
  category: EscalationCategory | "";
  module: string;
  channel: string;
  clinic: string;
  service: string;
  issueSubtype: string;
  customIssue: string;
  title: string;
  description: string;
  linkedTicketId: string;
  customerPhone: string;
  appointmentId: string;
  agentInvolved: string;
  otherAgentName: string;
}

interface SpeechResultEvent {
  resultIndex: number;
  results: ArrayLike<{ 0: { transcript: string } }>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type SpeechWindow = Window & { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor };

const emptyForm: FormState = { issueType: "escalation", referenceType: "customer", category: "", module: "", channel: "", clinic: "", service: "", issueSubtype: "", customIssue: "", title: "", description: "", linkedTicketId: "", customerPhone: "", appointmentId: "", agentInvolved: "", otherAgentName: "" };
const isCustomIssue = (value: string) => value === "Other / Not Listed" || value === "Others";

function formatBytes(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function appendSpeech(base: string, transcript: string) {
  const spoken = transcript.trim();
  if (!spoken) return base;
  const existing = base.trimEnd();
  if (!existing) return spoken;
  return `${existing}${/[.!?]$/.test(existing) ? " " : ". "}${spoken}`;
}

export function CreateEscalationPage() {
  const { employee } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const standardMode = searchParams.get("mode") === "standard";
  const standardKind = searchParams.get("kind");
  const showAgentSelector = !standardMode;
  const availableCategories = standardMode && standardKind === "bug" ? bugReportCategories : selectableCategories;
  const draftKey = `bark.escalation-draft.v1.${employee?.id ?? "unknown"}.${standardMode ? `standard-${standardKind === "feature" ? "feature" : "bug"}` : "escalation"}`;
  const initialDraft = useMemo(() => {
    try { return JSON.parse(window.localStorage.getItem(draftKey) ?? "null") as Partial<FormState> | null; } catch { return null; }
  }, [draftKey]);
  const [form, setForm] = useState<FormState>(() => {
    const prefix = standardMode ? standardKind === "feature" ? "Feature Request: " : "Bug Report: " : "";
    return { ...emptyForm, ...(prefix ? { title: prefix } : {}), ...initialDraft, issueType: standardMode ? "standard" : "escalation", customerPhone: "" };
  });
  const [attachments, setAttachments] = useState<AttachmentMetadata[]>([]);
  const [driveStatus, setDriveStatus] = useState<{ configured: boolean; authorized: boolean; ready: boolean; connectedEmail: string | null } | null>(null);
  const [createdIssueId, setCreatedIssueId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attachmentError, setAttachmentError] = useState("");
  const [pending, setPending] = useState(false);
  const [draftRestored, setDraftRestored] = useState(Boolean(initialDraft));
  const [titleEdited, setTitleEdited] = useState(Boolean(initialDraft?.title || standardMode));
  const fileRef = useRef<HTMLInputElement>(null);
  const attachmentFiles = useRef(new Map<string, File>());
  const uploadedAttachmentIds = useRef(new Set<string>());
  const speechRecognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechBaseDescriptionRef = useRef("");
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const [agents, setAgents] = useState<Array<{ email: string; displayName: string }>>([]);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [agentsError, setAgentsError] = useState("");

  useEffect(() => {
    void escalationAttachmentService.getAttachmentStatus()
      .then(setDriveStatus)
      .catch(() => setDriveStatus({ configured: false, authorized: false, ready: false, connectedEmail: null }));
  }, []);

  useEffect(() => () => {
    const recognition = speechRecognitionRef.current;
    if (recognition) {
      recognition.onend = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.abort();
    }
  }, []);

  useEffect(() => {
    if (!showAgentSelector) return undefined;
    const controller = new AbortController();
    setAgentsLoading(true);
    void fetch(`${dataSources.internalApi.baseUrl}/dashboard/leaderboard-agents`, { credentials: "include", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load the agent list.");
        return await response.json() as { data?: Array<{ email: string; displayName: string }> };
      })
      .then((result) => { setAgents(result.data ?? []); setAgentsError(""); })
      .catch((cause) => { if (!controller.signal.aborted) setAgentsError(cause instanceof Error ? cause.message : "Could not load the agent list."); })
      .finally(() => { if (!controller.signal.aborted) setAgentsLoading(false); });
    return () => controller.abort();
  }, [showAgentSelector]);

  useEffect(() => {
    const safeDraft = { ...form, customerPhone: "" };
    const hasContent = Boolean(form.category || form.title || form.description || form.linkedTicketId || form.appointmentId);
    if (hasContent) window.localStorage.setItem(draftKey, JSON.stringify(safeDraft));
  }, [draftKey, form]);

  if (!employee) return null;
  const category = form.category ? categoryDefinitions[form.category] : null;
  const parentValue = form.category === "pawcare" ? form.module : form.category === "ticket" ? form.channel : form.category === "clinicops" ? form.service : "";
  const issueOptions = category?.issues ?? (parentValue ? category?.parents?.[parentValue] ?? [] : []);
  const selectedPolicy = form.category ? getSlaPolicy(form.issueType, form.category) : null;
  const selectedCategory = form.category;
  const routingOwner = selectedCategory ? mockEmployees.find((candidate) => candidate.id === routingOwnerIds[selectedCategory]) : undefined;
  const allowed = canCreateEscalation(employee);

  const setValue = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => { const next = { ...current }; delete next[key]; return next; });
  };

  const startSpeechToText = () => {
    if (speechRecognitionRef.current) return;
    const speechWindow = window as SpeechWindow;
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechError("Speech-to-text isn’t supported in this browser. Try Chrome or Edge.");
      return;
    }
    setSpeechError("");
    speechBaseDescriptionRef.current = form.description;
    const recognition = new SpeechRecognition();
    recognition.lang = navigator.language || "en-IN";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).map((result) => result[0]?.transcript ?? "").join(" ").trim();
      setValue("description", appendSpeech(speechBaseDescriptionRef.current, transcript));
    };
    recognition.onerror = (event) => {
      const messages: Record<string, string> = {
        "not-allowed": "Microphone access was blocked. Allow microphone access in your browser and try again.",
        "service-not-allowed": "Speech recognition is blocked by the browser or device policy.",
        "no-speech": "No speech was detected. Try speaking again.",
        network: "Speech recognition couldn’t connect. Check your connection and try again.",
      };
      setSpeechError(messages[event.error] ?? "Speech recognition stopped unexpectedly. Try again.");
    };
    recognition.onend = () => {
      setIsListening(false);
      speechRecognitionRef.current = null;
    };
    speechRecognitionRef.current = recognition;
    setIsListening(true);
    try { recognition.start(); }
    catch {
      setIsListening(false);
      speechRecognitionRef.current = null;
      setSpeechError("Couldn’t start speech recognition. Check microphone access and try again.");
    }
  };

  const stopSpeechToText = () => speechRecognitionRef.current?.stop();

  const selectCategory = (nextCategory: EscalationCategory) => {
    setForm((current) => ({ ...current, category: nextCategory, module: "", channel: "", clinic: "", service: "", issueSubtype: "", customIssue: "", title: titleEdited ? current.title : "" }));
    setErrors({});
  };

  const selectParent = (value: string) => {
    setForm((current) => ({ ...current, module: current.category === "pawcare" ? value : "", channel: current.category === "ticket" ? value : "", service: current.category === "clinicops" ? value : "", issueSubtype: "", customIssue: "", title: titleEdited ? current.title : "" }));
  };

  const selectIssue = (value: string) => {
    setForm((current) => ({ ...current, issueSubtype: value, customIssue: isCustomIssue(value) ? current.customIssue : "", title: titleEdited ? current.title : value }));
    setErrors((current) => ({ ...current, issueSubtype: "" }));
  };

  const addFiles = (files: FileList | File[]) => {
    const next: AttachmentMetadata[] = [];
    let validationError = "";
    for (const file of Array.from(files)) {
      if (!acceptedAttachmentTypes.includes(file.type)) { validationError = `${file.name} is not a supported image or document.`; continue; }
      if (!file.size || file.size > MAX_ATTACHMENT_BYTES) { validationError = `${file.name} must be between 1 byte and ${formatBytes(MAX_ATTACHMENT_BYTES)}.`; continue; }
      if (attachments.length + next.length >= 10) { validationError = "An issue can have up to 10 attachments."; break; }
      const id = crypto.randomUUID();
      next.push({ id, name: file.name, size: file.size, type: file.type });
      attachmentFiles.current.set(id, file);
    }
    if (next.length) setAttachments((current) => [...current, ...next]);
    setAttachmentError(validationError);
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (!form.category) next.category = "Choose the tool or operational area.";
    if (form.category === "clinicops" && !form.clinic) next.clinic = "Choose the clinic involved.";
    if (category?.parents && !parentValue) next.parent = `Choose ${category.parentLabel?.toLowerCase()}.`;
    if (!form.issueSubtype) next.issueSubtype = "Choose the issue that best matches the problem.";
    if (isCustomIssue(form.issueSubtype) && !form.customIssue.trim()) next.customIssue = "Describe the issue that is not listed.";
    if (!form.title.trim()) next.title = "Enter a short issue title.";
    if (form.referenceType === "customer") {
      if (!/^[A-Z0-9-]{4,30}$/.test(form.linkedTicketId.replace(/\s+/g, "").toUpperCase())) next.linkedTicketId = "Enter a valid ticket ID using letters, numbers, or hyphens.";
      if (!/^\d{10}$/.test(form.customerPhone)) next.customerPhone = "Enter exactly 10 digits.";
    }
    if (showAgentSelector && form.agentInvolved === "__other__" && !form.otherAgentName.trim()) next.otherAgentName = "Enter the agent name or description.";
    if (form.description.trim().length < 10) next.description = "Describe what happened and the assistance required (at least 10 characters).";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if ((!createdIssueId && !validate()) || !form.category || pending) return;
    if (!createdIssueId && attachments.length && !driveStatus?.ready) {
      setAttachmentError("Google Drive uploads are not connected. Ask an administrator to reconnect Gmail from Team Email, then try again.");
      return;
    }
    let issueAlreadyCreated = Boolean(createdIssueId);
    setPending(true);
    try {
      let issueId = createdIssueId;
      if (!issueId) {
        const input: CreateEscalationInput = {
          issueType: form.issueType, referenceType: form.referenceType, title: form.title.trim(), description: `${showAgentSelector && form.agentInvolved ? `Agent: ${form.agentInvolved === "__other__" ? form.otherAgentName.trim() : agents.find((agent) => agent.email === form.agentInvolved)?.displayName ?? form.agentInvolved}\n\n` : ""}${form.description.trim()}`, category: form.category,
          issueSubtype: form.issueSubtype, attachments,
          ...(form.module ? { module: form.module } : {}), ...(form.channel ? { channel: form.channel } : {}),
          ...(form.clinic ? { clinic: form.clinic } : {}), ...(form.service ? { service: form.service } : {}),
          ...(form.customIssue ? { customIssue: form.customIssue.trim() } : {}), ...(form.linkedTicketId ? { linkedTicketId: form.linkedTicketId } : {}),
          ...(form.customerPhone ? { customerPhone: form.customerPhone } : {}), ...(form.appointmentId ? { appointmentId: form.appointmentId.trim().toUpperCase() } : {}),
        };
        const created = await escalationService.createEscalation(input, employee);
        issueId = created.id;
        issueAlreadyCreated = true;
        setCreatedIssueId(issueId);
        window.localStorage.removeItem(draftKey);
      }
      for (const attachment of attachments) {
        if (attachment.driveFileId || uploadedAttachmentIds.current.has(attachment.id)) continue;
        const file = attachmentFiles.current.get(attachment.id);
        if (!file) throw new Error(`The local file ${attachment.name} is no longer available. Remove it and create a new issue with the file attached.`);
        const uploaded = await escalationAttachmentService.uploadAttachment(issueId, attachment, file);
        uploadedAttachmentIds.current.add(attachment.id);
        setAttachments((current) => current.map((item) => item.id === attachment.id ? uploaded : item));
      }
      navigate(`/escalations/${issueId}`, { replace: true });
    } catch (caught) {
      const detail = caught instanceof Error ? caught.message : "The operation failed.";
      setErrors({ submit: issueAlreadyCreated ? `The issue was created, but an attachment could not be uploaded: ${detail} Select Retry upload to continue.` : detail });
    } finally { setPending(false); }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div><Link to="/escalations" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><ArrowLeft size={17} />Back to Escalations</Link><h1 className="mt-3 text-[clamp(1.65rem,3vw,2rem)] font-semibold tracking-[-0.035em] text-primary">{standardMode ? standardKind === "feature" ? "Feature Request" : "Report a Bug" : "Create Escalation"}</h1><p className="mt-2 text-[15px] text-secondary">{standardMode ? standardKind === "bug" ? "Report a software or workflow bug and choose the affected product area." : "Submit a feature request for Clinic Sales or Clinic Ops." : "Record an operational issue and route it to one accountable owner."}</p></div>
      {draftRestored && <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-info-border bg-info-soft p-4 text-sm text-info sm:flex-row sm:items-center sm:justify-between"><span><strong>Draft restored.</strong> Customer phone and attachments are never retained in drafts.</span><Button variant="ghost" onClick={() => { window.localStorage.removeItem(draftKey); setForm(emptyForm); setAttachments([]); setDraftRestored(false); setTitleEdited(false); }}>Discard draft</Button></div>}
      {!allowed && <div role="alert" className="rounded-[var(--radius-md)] border border-error-border bg-error-soft p-4 text-sm text-error">Your current demo role cannot create operational escalations.</div>}
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-5" noValidate>
        <Card className="p-5 sm:p-6">
          <div className="mb-5 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-[var(--radius-md)] bg-brand-soft text-brand-strong"><UserRound size={19} /></span><div><h2 className="font-semibold text-primary">Reporter information</h2><p className="text-sm text-secondary">Populated from your signed-in profile</p></div></div>
          <dl className="grid gap-4 rounded-[var(--radius-md)] bg-subtle p-4 sm:grid-cols-2 lg:grid-cols-4">{[["Name", employee.displayName], ["Role", employee.roleLabel], ["Department", employee.department], ["Team or clinic", employee.assignment]].map(([term, value]) => <div key={term}><dt className="text-xs font-medium text-muted">{term}</dt><dd className="mt-1 text-sm font-semibold text-primary">{value}</dd></div>)}</dl>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="font-semibold text-primary">Reference information</h2>
          <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Reference type">{(["customer", "internal"] as ReferenceType[]).map((type) => <button key={type} type="button" role="radio" aria-checked={form.referenceType === type} onClick={() => setForm((current) => ({ ...current, referenceType: type, ...(type === "internal" ? { linkedTicketId: "", customerPhone: "" } : {}) }))} className={`min-h-10 rounded-full border px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${form.referenceType === type ? "border-brand bg-brand-soft text-brand-strong" : "border-default text-secondary hover:bg-hover"}`}>{type === "customer" ? "Customer / Ticket Issue" : "Internal Issue"}</button>)}</div>
          {form.referenceType === "customer" ? <div className="mt-5 grid gap-4 sm:grid-cols-2"><Field label="Linked Ticket ID" error={errors.linkedTicketId} required><input className={fieldClass} value={form.linkedTicketId} onChange={(event) => setValue("linkedTicketId", event.target.value.toUpperCase().replace(/\s+/g, ""))} placeholder="TKT-80421" aria-invalid={Boolean(errors.linkedTicketId)} /></Field><Field label="Customer phone number" error={errors.customerPhone} required hint="10-digit legacy Indian format. Masked in case views."><input className={fieldClass} inputMode="numeric" maxLength={10} value={form.customerPhone} onChange={(event) => setValue("customerPhone", event.target.value.replace(/\D/g, ""))} placeholder="9000000000" aria-invalid={Boolean(errors.customerPhone)} /></Field></div> : <p className="mt-4 flex items-start gap-2 rounded-[var(--radius-md)] bg-subtle p-3 text-sm text-secondary"><ShieldCheck size={17} className="mt-0.5 shrink-0 text-brand" />No fictional customer information is required for internal operational issues.</p>}
          <div className="mt-4 max-w-md"><Field label="Appointment ID" hint="Optional"><input className={fieldClass} value={form.appointmentId} onChange={(event) => setValue("appointmentId", event.target.value)} placeholder="APT-2048" /></Field></div>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="font-semibold text-primary">{standardMode && standardKind === "bug" ? "Product or clinic area" : "Clinic issue area"} <span className="text-error">*</span></h2><p className="mt-1 text-sm text-secondary">{standardMode && standardKind === "bug" ? "Choose the affected system or clinic area, then select the issue." : "Choose Clinic Sales or Clinic Ops, then select the issue."}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">{availableCategories.map((id) => { const option = categoryDefinitions[id]; const Icon = option.icon; return <button key={option.id} type="button" aria-pressed={form.category === option.id} onClick={() => selectCategory(option.id)} className={`min-h-28 rounded-[var(--radius-md)] border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${form.category === option.id ? "border-brand bg-brand-soft" : "border-default bg-surface hover:bg-hover"}`}><Icon size={20} className={form.category === option.id ? "text-brand-strong" : "text-muted"} /><span className="mt-3 block text-sm font-semibold text-primary">{option.name}</span><span className="mt-1 block text-xs leading-4 text-muted">{option.description}</span></button>; })}</div>
          {errors.category && <p role="alert" className="mt-2 text-sm text-error">{errors.category}</p>}

          {category && <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {form.category === "clinicops" && <Field label="Clinic" required error={errors.clinic}><select className={fieldClass} value={form.clinic} onChange={(event) => setValue("clinic", event.target.value)}><option value="">Select clinic</option>{clinics.map((clinic) => <option key={clinic}>{clinic}</option>)}</select></Field>}
            {category.parents && <Field label={category.parentLabel ?? "Area"} required error={errors.parent}><select className={fieldClass} value={parentValue} onChange={(event) => selectParent(event.target.value)}><option value="">Select {category.parentLabel?.toLowerCase()}</option>{Object.keys(category.parents).map((parent) => <option key={parent}>{parent}</option>)}</select></Field>}
            <Field label="Issue" required error={errors.issueSubtype}><select className={fieldClass} disabled={Boolean(category.parents && !parentValue)} value={form.issueSubtype} onChange={(event) => selectIssue(event.target.value)}><option value="">Select issue</option>{issueOptions.map((issue) => <option key={issue}>{issue}</option>)}{form.category === "clinicops" && <option>Other / Not Listed</option>}</select></Field>
            {showAgentSelector && <Field label="Agent involved" hint="Optional. Select Other if the agent is not listed."><select className={fieldClass} value={form.agentInvolved} onChange={(event) => { setValue("agentInvolved", event.target.value); if (event.target.value !== "__other__") setValue("otherAgentName", ""); }}><option value="">Select agent</option>{agents.map((agent) => <option key={agent.email} value={agent.email}>{agent.displayName}</option>)}<option value="__other__">Other</option></select>{agentsLoading && <span className="mt-1 block text-xs text-muted">Loading agents…</span>}{agentsError && <span role="status" className="mt-1 block text-xs text-warning">{agentsError}</span>}</Field>}
            {showAgentSelector && form.agentInvolved === "__other__" && <Field label="Agent name or details" required error={errors.otherAgentName}><input className={fieldClass} value={form.otherAgentName} onChange={(event) => setValue("otherAgentName", event.target.value)} placeholder="Enter a name or describe who was involved" /></Field>}
            {isCustomIssue(form.issueSubtype) && <Field label="Custom issue description" required error={errors.customIssue}><input className={fieldClass} value={form.customIssue} onChange={(event) => setValue("customIssue", event.target.value)} /></Field>}
          </div>}
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="font-semibold text-primary">Issue details</h2>
          <div className="mt-4 space-y-4"><Field label="Issue title" required error={errors.title}><input className={fieldClass} value={form.title} onChange={(event) => { setTitleEdited(true); setValue("title", event.target.value); }} placeholder="Short, specific summary" /></Field>
            <div className="block">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2"><label htmlFor="issue-description" className={labelClass}>Description{form.issueType === "escalation" && <span className="text-error"> *</span>}</label><Button type="button" variant={isListening ? "secondary" : "ghost"} onClick={isListening ? stopSpeechToText : startSpeechToText} icon={isListening ? <MicOff size={16} /> : <Mic size={16} />}>{isListening ? "Stop dictation" : "Speak description"}</Button></div>
              <textarea id="issue-description" className={`${fieldClass} min-h-32 resize-y py-3`} value={form.description} onChange={(event) => setValue("description", event.target.value)} aria-invalid={Boolean(errors.description)} aria-describedby="description-hint" readOnly={isListening} />
              <span id="description-hint" className="mt-1 block text-xs text-muted">Describe what happened, what was expected, and what assistance is required. Spoken words are added to any existing text.</span>
              {isListening && <span role="status" className="mt-1 block text-xs font-medium text-brand">Listening… speak clearly, then select Stop dictation.</span>}
              {speechError && <span role="alert" className="mt-1 block text-sm text-error">{speechError}</span>}
              {errors.description && <span role="alert" className="mt-1 block text-sm text-error">{errors.description}</span>}
            </div>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-[var(--radius-md)] bg-info-soft text-info"><Paperclip size={19} /></span><div><h2 className="font-semibold text-primary">Supporting attachments</h2><p className="text-sm text-secondary">Images, PDF, or text files up to {formatBytes(MAX_ATTACHMENT_BYTES)} each</p></div></div>
          <input ref={fileRef} type="file" multiple className="sr-only" accept={acceptedAttachmentTypes.join(",")} onChange={(event) => event.target.files && addFiles(event.target.files)} />
          <button type="button" disabled={Boolean(createdIssueId)} onClick={() => fileRef.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event: DragEvent<HTMLButtonElement>) => { event.preventDefault(); addFiles(event.dataTransfer.files); }} className="mt-4 flex min-h-28 w-full flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-input-hover bg-subtle px-4 text-center hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60"><UploadCloud size={22} className="text-brand" /><span className="mt-2 text-sm font-semibold text-primary">Choose files or drop them here</span><span className="mt-1 text-xs text-muted">Files upload privately to the shared Bark Google Drive when you create the issue. Up to 10 files, {formatBytes(MAX_ATTACHMENT_BYTES)} each.</span></button>
          {attachments.length > 0 && !driveStatus?.ready && <p role="status" className="mt-2 rounded-[var(--radius-md)] border border-warning-border bg-warning-soft p-3 text-sm text-warning">Drive is not connected for attachments yet. An administrator must enable Google Drive API and reconnect the shared Gmail account from Team Email.</p>}
          {attachments.length > 0 && driveStatus?.ready && <p className="mt-2 text-xs text-secondary">Private Drive storage connected as {driveStatus.connectedEmail}; only users with access to this issue can view its attachments.</p>}
          {attachmentError && <p role="alert" className="mt-2 text-sm text-error">{attachmentError}</p>}
          {attachments.length > 0 && <ul className="mt-3 space-y-2">{attachments.map((file) => <li key={file.id} className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-default p-3"><span className="flex min-w-0 items-center gap-3"><FileText size={18} className="shrink-0 text-muted" /><span className="min-w-0"><span className="block truncate text-sm font-semibold text-primary">{file.name}</span><span className="text-xs text-muted">{formatBytes(file.size)}{file.driveFileId || uploadedAttachmentIds.current.has(file.id) ? " · uploaded" : ""}</span></span></span><button type="button" disabled={Boolean(createdIssueId)} onClick={() => { attachmentFiles.current.delete(file.id); setAttachments((current) => current.filter((item) => item.id !== file.id)); }} className="grid size-10 place-items-center rounded-lg text-muted hover:bg-hover hover:text-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50" aria-label={`Remove ${file.name}`}><Trash2 size={17} /></button></li>)}</ul>}
        </Card>

        <Card className="overflow-hidden"><div className="border-b border-default p-5 sm:p-6"><h2 className="font-semibold text-primary">Routing and SLA preview</h2><p className="mt-1 text-sm text-secondary">Legacy defaults for this frontend demonstration.</p></div>{form.category && selectedPolicy && routingOwner ? <dl className="grid gap-px bg-default sm:grid-cols-3"><Preview term="Accountable owner" value={routingOwner.displayName} detail={`${categoryDefinitions[form.category].assignedTeam} · Tier 1`} /><Preview term="Priority" value={selectedPolicy.priority} detail={form.issueType === "standard" ? "Standard operational tracking" : "Based on selected category"} /><Preview term="Target response SLA" value={formatSlaTarget(selectedPolicy.minutes)} detail="Legacy default, not a resolution SLA" /></dl> : <p className="p-6 text-sm text-muted">Choose a tool or operational area to preview routing and SLA.</p>}</Card>

        {errors.submit && <p role="alert" className="rounded-[var(--radius-md)] border border-error-border bg-error-soft p-4 text-sm text-error">{errors.submit}</p>}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end"><Button variant="secondary" onClick={() => navigate("/escalations")}>Cancel</Button><Button type="submit" disabled={!allowed || pending || isListening} icon={pending ? <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none" /> : <CheckCircle2 size={17} />}>{pending ? createdIssueId ? "Uploading…" : "Creating…" : isListening ? "Stop dictation to submit" : createdIssueId ? "Retry upload" : `Create ${form.issueType === "standard" ? "Issue" : "Escalation"}`}</Button></div>
      </form>
      <p className="flex items-start gap-2 text-xs text-muted"><Info size={14} className="mt-0.5 shrink-0" />Frontend permissions and routing are demonstration behavior only. A future backend must independently enforce authorization and audit integrity.</p>
    </div>
  );
}

function Field({ label, required, error, hint, children }: { label: string; required?: boolean | undefined; error?: string | undefined; hint?: string | undefined; children: React.ReactNode }) {
  return <label className="block"><span className={labelClass}>{label}{required && <span className="text-error"> *</span>}</span>{children}{hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}{error && <span role="alert" className="mt-1 block text-sm text-error">{error}</span>}</label>;
}

function Preview({ term, value, detail }: { term: string; value: string; detail: string }) {
  return <div className="bg-surface p-5"><dt className="text-xs font-semibold uppercase tracking-wide text-muted">{term}</dt><dd className="mt-2 text-lg font-semibold text-primary">{value}</dd><p className="mt-1 text-xs text-secondary">{detail}</p></div>;
}
