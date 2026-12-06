import { Check, EyeOff, LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { APP_MODULES } from "../../shared/app-modules";
import type { AppModuleKey } from "../../shared/app-modules";
import { getMockModuleStates, setMockModuleVisibility } from "../../shared/module-visibility";
import { Card } from "../components/ui/Card";

interface ModuleState { key: AppModuleKey; group: string; label: string; description: string; enabled: boolean }
interface RoleOption { key: string; name: string; active: boolean }
const DEFAULT_SCOPE = "__default__";
const MOCK_ROLES: RoleOption[] = [
  { key: "sales-agent", name: "Sales Agent", active: true },
  { key: "outsource-agent", name: "Outsource Agents", active: true },
  { key: "clinic-front-desk", name: "Clinic Front Desk", active: true },
  { key: "doctor", name: "Doctor", active: true },
  { key: "groomer", name: "Groomer", active: true },
  { key: "sales-team-lead", name: "Sales Team Lead", active: true },
  { key: "clinic-manager", name: "Clinic Manager", active: true },
  { key: "sales-manager", name: "Sales Manager", active: true },
  { key: "zonal-head", name: "Zonal Head", active: true },
  { key: "central-management", name: "Central Management", active: true },
];
const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";
const mockMode = import.meta.env.VITE_USE_MOCK_AUTH === "true";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { ...init, credentials: "include", headers: { "content-type": "application/json", ...init?.headers } });
  const payload = await response.json().catch(() => null) as { data?: T; error?: { message?: string } } | null;
  if (!response.ok) throw new Error(payload?.error?.message ?? "The module setting could not be saved.");
  return payload?.data as T;
}

export function AdminModuleVisibilityPanel() {
  const [modules, setModules] = useState<ModuleState[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>(MOCK_ROLES);
  const [scope, setScope] = useState(DEFAULT_SCOPE);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<AppModuleKey | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadModules = async (selectedScope: string) => {
    const roleKey = selectedScope === DEFAULT_SCOPE ? null : selectedScope;
    if (mockMode) {
      setModules(getMockModuleStates(roleKey));
      return;
    }
    const query = roleKey ? `?role=${encodeURIComponent(roleKey)}` : "?scope=default";
    setModules(await api<ModuleState[]>(`/modules${query}`));
  };

  const load = async () => {
    setLoading(true); setError("");
    try {
      if (!mockMode) {
        const roleRows = await api<Array<{ key: string; name: string; active: boolean }>>("/admin/roles");
        setRoles(roleRows.filter((role) => role.active && !["god", "system-administrator"].includes(role.key)));
      }
      await loadModules(scope);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not load module visibility."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const grouped = useMemo(() => APP_MODULES.map((module) => ({
    group: module.group,
    modules: modules.filter((item) => item.group === module.group),
  })).filter((item, index, items) => items.findIndex((candidate) => candidate.group === item.group) === index), [modules]);

  const selectScope = async (nextScope: string) => {
    setScope(nextScope); setLoading(true); setError(""); setSuccess("");
    try { await loadModules(nextScope); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Could not load the selected role settings."); }
    finally { setLoading(false); }
  };

  const toggle = async (module: ModuleState) => {
    setSavingKey(module.key); setError(""); setSuccess("");
    const enabled = !module.enabled;
    const roleKey = scope === DEFAULT_SCOPE ? undefined : scope;
    const scopeName = roleKey ? roles.find((role) => role.key === roleKey)?.name ?? roleKey : "All staff default";
    const reason = `Admin set ${module.label} ${enabled ? "visible" : "hidden"} for ${scopeName}.`;
    try {
      if (mockMode) {
        setMockModuleVisibility(module.key, enabled, roleKey);
      } else {
        await api(`/admin/modules/${encodeURIComponent(module.key)}/visibility`, { method: "PUT", body: JSON.stringify({ enabled, ...(roleKey ? { roleKey } : {}), reason }) });
      }
      setModules((current) => current.map((item) => item.key === module.key ? { ...item, enabled } : item));
      window.dispatchEvent(new Event("bark:module-visibility-changed"));
      setSuccess(`${module.label} is now ${enabled ? "visible" : "hidden"} for ${scopeName}.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not save the module setting."); }
    finally { setSavingKey(null); }
  };

  const selectedRole = roles.find((role) => role.key === scope);
  return <div className="space-y-4">
    <div><h2 className="text-lg font-semibold text-primary">Section visibility</h2><p className="mt-1 text-sm text-secondary">Choose a staff role and set which app sections its members can see. Role settings override the All staff default. Administrator accounts retain access so they can configure and review every section.</p></div>
    <label className="block max-w-md"><span className="mb-1.5 block text-sm font-medium text-primary">Visibility settings for</span><select value={scope} onChange={(event) => void selectScope(event.target.value)} className="min-h-10 w-full rounded-lg border border-input bg-input px-3 text-sm text-primary"><option value={DEFAULT_SCOPE}>All staff (default)</option>{roles.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}</select></label>
    <div className="flex items-start gap-2 rounded-lg border border-info-border bg-info-soft p-3 text-sm text-info"><EyeOff size={16} className="mt-0.5 shrink-0" /><p>{selectedRole ? `These switches override the All staff defaults for ${selectedRole.name}.` : "These switches set the default visibility for all staff roles unless a role has its own override."} Hidden sections disappear from navigation and direct links redirect to an available section. Visibility does not grant role permissions.</p></div>
    {error && <p role="alert" className="rounded-lg border border-error-border bg-error-soft p-3 text-sm text-error">{error}</p>}
    {success && <p role="status" className="flex items-center gap-2 rounded-lg border border-success/30 bg-success-soft p-3 text-sm text-success"><Check size={15} />{success}</p>}
    {loading ? <Card className="p-5 text-sm text-secondary">Loading app sections…</Card> : <div className="grid gap-4 lg:grid-cols-2">{grouped.map(({ group, modules: rows }) => <Card key={group} className="overflow-hidden"><div className="border-b border-default px-4 py-3"><h3 className="font-semibold text-primary">{group}</h3></div><ul className="divide-y divide-default">{rows.map((module) => <li key={module.key} className="flex items-center justify-between gap-4 p-4"><div className="min-w-0"><p className="font-medium text-primary">{module.label}</p><p className="mt-0.5 text-xs leading-5 text-secondary">{module.description}</p></div><button type="button" role="switch" aria-checked={module.enabled} aria-label={`${module.enabled ? "Hide" : "Show"} ${module.label} for ${selectedRole?.name ?? "all staff"}`} disabled={savingKey !== null} onClick={() => void toggle(module)} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-wait disabled:opacity-60 ${module.enabled ? "bg-brand" : "bg-subtle"}`}><span className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${module.enabled ? "translate-x-6" : "translate-x-1"}`} />{savingKey === module.key && <LoaderCircle size={12} className="absolute right-1 animate-spin text-primary" />}</button></li>)}</ul></Card>)}</div>}
  </div>;
}
