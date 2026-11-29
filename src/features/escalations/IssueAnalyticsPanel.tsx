import { useEffect, useState } from "react";
import { AlertCircle, BarChart3, CheckCircle2, ExternalLink, LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { dataSources } from "../../config/data-sources";

interface CountItem { label: string; value: number }
interface MonthItem { label: string; created: number; resolved: number }
interface Analytics {
  days: string; total: number; resolved: number; open: number; resolutionRate: number; averageResolutionHours: number | null;
  byType: CountItem[]; byArea: CountItem[]; byStatus: CountItem[]; byPriority: CountItem[]; byClinic: CountItem[]; byEnvironment: CountItem[];
  months: MonthItem[]; pendingSheetUpdates: number;
}
interface SheetsStatus {
  configured: boolean; connectedEmail: string | null; sheetsAuthorized: boolean; ready: boolean; canManage: boolean;
  spreadsheetUrl: string | null; tabs: string[]; pending: number; latestFailure: string | null;
}
interface Envelope<T> { data?: T; error?: { message?: string } }

async function api<T>(path: string, init?: RequestInit) {
  const response = await fetch(dataSources.internalApi.baseUrl + path, {
    ...init, credentials: "include", headers: { "content-type": "application/json", ...init?.headers },
  });
  const body = await response.json().catch(() => null) as Envelope<T> | null;
  if (!response.ok) throw new Error(body?.error?.message ?? "The issue report could not be loaded.");
  return body?.data as T;
}

function Metric({ label, value, note }: { label: string; value: string | number; note?: string | undefined }) {
  return <Card className="p-4"><p className="text-xs font-medium text-muted">{label}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-primary">{value}</p>{note && <p className="mt-1 text-xs text-secondary">{note}</p>}</Card>;
}

function BarList({ title, items }: { title: string; items: CountItem[] }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return <Card className="p-5"><h3 className="font-semibold text-primary">{title}</h3>{items.length ? <div className="mt-4 space-y-3">{items.map((item) => <div key={item.label}><div className="mb-1 flex items-center justify-between gap-3 text-sm"><span className="truncate text-secondary">{item.label}</span><span className="shrink-0 font-semibold tabular-nums text-primary">{item.value}</span></div><div className="h-2 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-brand" style={{ width: Math.max(3, item.value / max * 100) + "%" }} /></div></div>)}</div> : <p className="mt-4 text-sm text-muted">No records in this period.</p>}</Card>;
}

export function IssueAnalyticsPanel() {
  const [status, setStatus] = useState<SheetsStatus | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [days, setDays] = useState("90");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    setLoading(true); setError("");
    try {
      const nextStatus = await api<SheetsStatus>("/escalation-reports/sheets/status");
      setStatus(nextStatus);
      setAnalytics(nextStatus.ready ? await api<Analytics>("/escalation-reports/analytics?days=" + days) : null);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not load the issue analytics."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, [days]);

  async function connectSheets() {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ authorizationUrl: string }>("/escalation-reports/sheets/connect", { method: "POST", body: "{}" });
      window.location.assign(result.authorizationUrl);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not start Google Sheets authorization."); setBusy(false); }
  }

  async function syncNow() {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ queued: number }>("/escalation-reports/sheets/sync", { method: "POST", body: "{}" });
      setNotice(result.queued ? "Queued " + result.queued + " records and history events for sync." : "The workbook is already up to date.");
      window.setTimeout(() => void refresh(), 1500);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not queue the workbook sync."); }
    finally { setBusy(false); }
  }

  const chartMax = Math.max(1, ...((analytics?.months ?? []).flatMap((month) => [month.created, month.resolved])));
  const clinicSalesEscalations = analytics?.byArea.find((area) => area.label === "On Clinic Sales")?.value ?? 0;
  const clinicOpsEscalations = analytics?.byArea.find((area) => area.label === "On Clinic Ops")?.value ?? 0;

  return <section className="space-y-5" aria-labelledby="issue-analytics-title">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><BarChart3 size={18} className="text-brand"/><h2 id="issue-analytics-title" className="text-lg font-semibold text-primary">Issue analytics</h2></div><p className="mt-1 text-sm text-secondary">Escalations, feature requests, and bugs summarized from the shared Google workbook.</p></div><div className="flex flex-wrap items-center gap-2"><label className="sr-only" htmlFor="issue-analytics-period">Reporting period</label><select id="issue-analytics-period" value={days} onChange={(event) => setDays(event.target.value)} className="min-h-10 rounded-lg border border-input bg-input px-3 text-sm text-primary"><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option><option value="all">All time</option></select>{status?.spreadsheetUrl && <a href={status.spreadsheetUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-default px-3 text-sm font-semibold text-secondary hover:bg-hover"><ExternalLink size={15}/>Open workbook</a>}</div></div>

    {error && <div role="alert" className="flex gap-2 rounded-lg border border-error-border bg-error-soft p-3 text-sm text-error"><AlertCircle size={17} className="mt-0.5 shrink-0"/><span>{error}</span></div>}
    {notice && <div role="status" className="rounded-lg border border-brand/20 bg-brand-soft p-3 text-sm text-brand-strong">{notice}</div>}

    {loading ? <Card className="flex items-center justify-center gap-2 p-10 text-sm text-secondary"><LoaderCircle size={18} className="animate-spin"/>Loading issue analytics…</Card> : !status?.configured ? <Card className="p-5"><h3 className="font-semibold text-primary">Google Sheets needs server setup</h3><p className="mt-2 text-sm text-secondary">The workbook is ready, but this app instance needs its Google OAuth credentials and token encryption key configured.</p></Card> : !status.ready ? <Card className="p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div><h3 className="font-semibold text-primary">Connect the Bark Google account</h3><p className="mt-2 max-w-2xl text-sm leading-6 text-secondary">Authorize spreadsheet access for this app instance. Local and online databases connect separately; if the app has no internet connection, queued updates sync when it reconnects.</p>{status.connectedEmail && <p className="mt-2 text-xs text-muted">Connected account: {status.connectedEmail}{status.sheetsAuthorized ? "" : " · needs Sheets permission"}</p>}</div>{status.canManage && <Button type="button" disabled={busy} onClick={() => void connectSheets()}>{busy ? "Opening Google…" : status.sheetsAuthorized ? "Reconnect Google Sheets" : "Connect Google Sheets"}</Button>}</div></Card> : <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-default bg-subtle/40 px-4 py-3"><div className="flex items-center gap-2 text-sm text-secondary"><CheckCircle2 size={17} className="text-brand"/>Connected as <strong className="text-primary">{status.connectedEmail}</strong><span className="text-muted">· {status.pending} updates pending</span></div><div className="flex flex-wrap items-center gap-2">{status.canManage && <Button type="button" variant="secondary" disabled={busy} icon={<RefreshCw size={15}/>} onClick={() => void syncNow()}>{busy ? "Syncing…" : "Sync now"}</Button>}</div></div>
      {status.latestFailure && <p role="status" className="rounded-lg border border-warning-border bg-warning-soft p-3 text-sm text-warning">The last Sheets update needs a retry: {status.latestFailure}</p>}
      {analytics && <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Total issues" value={analytics.total}/><Metric label="Open" value={analytics.open}/><Metric label="Resolved / closed" value={analytics.resolved}/><Metric label="Resolution rate" value={analytics.resolutionRate + "%"} note={analytics.averageResolutionHours === null ? undefined : "Average resolution: " + analytics.averageResolutionHours + " hours"}/></div>
        <div className="grid gap-4 xl:grid-cols-2"><BarList title="Issues by type" items={analytics.byType}/><BarList title="Issues by area" items={analytics.byArea}/><BarList title="Current status" items={analytics.byStatus}/><BarList title="Priority" items={analytics.byPriority}/></div>
        <div className="grid gap-4 xl:grid-cols-2"><Card className="p-5"><h3 className="font-semibold text-primary">Created and resolved over time</h3><div className="mt-4 flex h-48 items-end gap-3 border-b border-default pb-2">{analytics.months.map((month) => <div key={month.label} className="flex h-full min-w-0 flex-1 items-end justify-center gap-1" aria-label={month.label + ": " + month.created + " created, " + month.resolved + " resolved"}><div title={month.created + " created"} className="w-3 rounded-t bg-brand/70" style={{ height: Math.max(3, month.created / chartMax * 100) + "%" }}/><div title={month.resolved + " resolved"} className="w-3 rounded-t bg-info" style={{ height: Math.max(3, month.resolved / chartMax * 100) + "%" }}/></div>)}</div><div className="mt-2 flex justify-between text-[11px] text-muted">{analytics.months.map((month) => <span key={month.label}>{month.label}</span>)}</div><div className="mt-3 flex gap-4 text-xs text-secondary"><span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-brand/70"/>Created</span><span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-info"/>Resolved</span></div></Card><div className="grid gap-4 sm:grid-cols-2"><Card className="p-5"><p className="text-xs font-medium text-muted">On Clinic Sales</p><p className="mt-2 text-xl font-semibold text-primary">{clinicSalesEscalations}</p><p className="mt-1 text-sm text-secondary">escalations</p></Card><Card className="p-5"><p className="text-xs font-medium text-muted">On Clinic Ops</p><p className="mt-2 text-xl font-semibold text-primary">{clinicOpsEscalations}</p><p className="mt-1 text-sm text-secondary">escalations</p></Card><BarList title="By clinic" items={analytics.byClinic}/><BarList title="Source instance" items={analytics.byEnvironment}/></div></div>
      </>}
    </>}
  </section>;
}
