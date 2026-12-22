import { useEffect, useState } from "react";
import { ExternalLink, FileSpreadsheet, Filter, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { canManageWorkspace } from "../auth/workspaceAccess";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";

interface WorkspaceSheet {
  id: string;
  name: string;
  spreadsheetId: string;
  sheetGid: number;
  sheetUrl: string;
  embedUrl: string;
}
interface ApiBody<T> { data?: T; error?: { message?: string } }

const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";
const inputClass = "mt-1.5 min-h-11 w-full rounded-lg border border-input bg-input px-3 text-sm text-primary placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";
const labelClass = "block text-sm font-medium text-primary";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { ...init, credentials: "include", headers: { "content-type": "application/json", ...init?.headers } });
  const body = await response.json().catch(() => null) as ApiBody<T> | null;
  if (!response.ok) throw new Error(body?.error?.message ?? "Workspace could not be loaded.");
  return body?.data as T;
}

export function WorkspacePage() {
  const { employee } = useAuth();
  const canManage = canManageWorkspace(employee?.role);
  const [sheets, setSheets] = useState<WorkspaceSheet[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<WorkspaceSheet | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api<WorkspaceSheet[]>("/workspace/sheets")
      .then((rows) => {
        if (!active) return;
        setSheets(rows);
        setSelectedId(rows[0]?.id ?? null);
      })
      .catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : "Workspace could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const selectedSheet = sheets.find((sheet) => sheet.id === selectedId) ?? null;

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setName("");
    setUrl("");
    setFormError(null);
  };

  const startCreate = () => {
    setEditing(null);
    setName("");
    setUrl("");
    setFormError(null);
    setFormOpen(true);
  };

  const startEdit = (sheet: WorkspaceSheet) => {
    setEditing(sheet);
    setName(sheet.name);
    setUrl(sheet.sheetUrl);
    setFormError(null);
    setFormOpen(true);
  };

  const saveSheet = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const saved = await api<WorkspaceSheet>(editing ? `/workspace/sheets/${editing.id}` : "/workspace/sheets", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({ name, url }),
      });
      setSheets((current) => [...current.filter((sheet) => sheet.id !== saved.id), saved].sort((left, right) => left.name.localeCompare(right.name)));
      setSelectedId(saved.id);
      closeForm();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "The sheet section could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const removeSheet = async (sheet: WorkspaceSheet) => {
    if (!window.confirm(`Remove “${sheet.name}” from Workspace? The Google Sheet itself will not be deleted.`)) return;
    setRemovingId(sheet.id);
    setLoadError(null);
    try {
      await api<{ id: string; removed: boolean }>(`/workspace/sheets/${sheet.id}`, { method: "DELETE" });
      const remaining = sheets.filter((item) => item.id !== sheet.id);
      setSheets(remaining);
      if (selectedId === sheet.id) setSelectedId(remaining[0]?.id ?? null);
      if (editing?.id === sheet.id) closeForm();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "The section could not be removed.");
    } finally {
      setRemovingId(null);
    }
  };

  return <div className="space-y-6">
    <PageHeader
      eyebrow="Workspace"
      title="Shared sheets"
      description="Open team Google Sheets here and edit the live source with your existing Google access."
      action={canManage ? <Button onClick={startCreate} icon={<Plus size={16} />}>Add Workspace +</Button> : undefined}
    />

    <p className="rounded-lg border border-info-border bg-info-soft px-4 py-3 text-sm leading-6 text-info">Sheet edits save directly to Google Sheets and update there in real time. Each teammate needs Google access to the linked sheet to edit it.</p>
    {loadError && <p role="alert" className="rounded-lg border border-error-border bg-error-soft p-3 text-sm text-error">{loadError}</p>}

    {formOpen && <Card className="p-5">
      <form onSubmit={(event) => void saveSheet(event)} className="space-y-4">
        <div className="flex items-start justify-between gap-3"><div><h2 className="text-base font-semibold text-primary">{editing ? "Edit sheet section" : "Add a sheet section"}</h2><p className="mt-1 text-sm text-secondary">Give the section a short name and paste its Google Sheets link.</p></div><button type="button" onClick={closeForm} aria-label="Close sheet form" className="grid size-9 place-items-center rounded-lg text-muted hover:bg-hover hover:text-primary"><X size={17} /></button></div>
        <div className="grid gap-4 md:grid-cols-2">
          <label className={labelClass}>Section name<input required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="Daily bookings" className={inputClass} /></label>
          <label className={labelClass}>Google Sheet link<input required type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" className={inputClass} /></label>
        </div>
        {formError && <p role="alert" className="rounded-lg border border-error-border bg-error-soft p-3 text-sm text-error">{formError}</p>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={saving} icon={<Save size={15} />}>{saving ? "Saving…" : editing ? "Save changes" : "Add sheet"}</Button><Button type="button" variant="secondary" onClick={closeForm}>Cancel</Button></div>
      </form>
    </Card>}

    {loading ? <Card className="p-10 text-center text-sm text-secondary">Loading Workspace…</Card> : !sheets.length ? <Card><EmptyState icon={FileSpreadsheet} title="No sheets added yet" description={canManage ? "Add the first shared Google Sheet. It will appear here for the team." : "Your team lead or administrator can add shared sheets here."} /></Card> : <div className="grid items-start gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
      <Card className="overflow-hidden p-2">
        <div className="flex items-center justify-between px-3 pb-2 pt-2"><h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Workspace sheets</h2><span className="text-xs tabular-nums text-muted">{sheets.length}</span></div>
        <nav aria-label="Workspace sheets" className="space-y-1">{sheets.map((sheet) => <div key={sheet.id} className={`flex items-center gap-1 rounded-lg ${selectedId === sheet.id ? "bg-active" : "hover:bg-hover"}`}><button type="button" aria-pressed={selectedId === sheet.id} onClick={() => setSelectedId(sheet.id)} className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-3 text-left text-sm font-medium ${selectedId === sheet.id ? "text-brand-strong" : "text-secondary hover:text-primary"}`}><FileSpreadsheet size={16} className="shrink-0" aria-hidden="true" /><span className="truncate">{sheet.name}</span></button>{canManage && <button type="button" onClick={() => startEdit(sheet)} aria-label={`Edit ${sheet.name}`} className="grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-elevated hover:text-primary"><Pencil size={14} /></button>}</div>)}</nav>
      </Card>

      {selectedSheet && <Card className="min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default px-4 py-3 sm:px-5"><div className="min-w-0"><h2 className="truncate text-base font-semibold text-primary">{selectedSheet.name}</h2><p className="mt-1 text-xs text-muted">Live Google Sheet</p></div><div className="flex shrink-0 items-center gap-2"><a href={selectedSheet.sheetUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-default bg-elevated px-3 text-xs font-semibold text-secondary hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><ExternalLink size={14} />Open full sheet</a>{canManage && <Button type="button" variant="ghost" disabled={removingId === selectedSheet.id} onClick={() => void removeSheet(selectedSheet)} icon={<Trash2 size={15} />}>Remove</Button>}</div></div>
        <div className="flex items-start gap-2 border-b border-default bg-info-soft px-4 py-2.5 text-xs leading-5 text-info"><Filter size={15} className="mt-0.5 shrink-0" aria-hidden="true" /><p>Filter rows or create a saved view from the sheet toolbar: choose <strong>Data → Create a filter view</strong>. The view is saved in the Google Sheet.</p></div>
        <iframe key={selectedSheet.id} title={`${selectedSheet.name} Google Sheet`} src={selectedSheet.embedUrl} className="h-[72vh] min-h-[560px] w-full bg-surface" referrerPolicy="strict-origin-when-cross-origin" allow="clipboard-read; clipboard-write" />
      </Card>}
    </div>}
  </div>;
}
