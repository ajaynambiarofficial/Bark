import { Activity, ArrowUpRight, BarChart3, CalendarClock, Coffee, Headphones, LoaderCircle, PhoneCall, RefreshCw, Utensils } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Employee } from "../../types/auth";
import { dataSources } from "../../config/data-sources";
import { loadAgentProductivity, normalizeAgentLogin, type AgentProductivity, type AgentProductivityData } from "../../features/dashboard/agent-productivity.service";
import { Card } from "../ui/Card";

const refreshIntervalMs = 2 * 60 * 1000;
const workbookUrl = `https://docs.google.com/spreadsheets/d/${dataSources.dashboardSheets.agentProductivity.spreadsheetId}/edit?usp=sharing`;
const salesRoles = new Set<Employee["role"]>(["sales-agent", "outsource-agent", "sales-team-lead", "sales-manager", "zonal-head", "central-management", "system-administrator", "god"]);

function belongsToEmployee(agent: AgentProductivity, employee: Employee): boolean {
  const identifiers = [employee.displayName, employee.email.split("@")[0] ?? "", employee.email]
    .map(normalizeAgentLogin).filter(Boolean);
  const login = normalizeAgentLogin(agent.loginName);
  if (identifiers.some((identifier) => identifier === login)) return true;
  const nameParts = employee.displayName.trim().split(/\s+/);
  const firstName = normalizeAgentLogin(nameParts[0] ?? "");
  const fullName = normalizeAgentLogin(employee.displayName);
  if (!firstName || !login.startsWith(firstName) || login.length !== fullName.length) return false;
  const suffixA = login.slice(firstName.length);
  const suffixB = fullName.slice(firstName.length);
  if (Math.abs(suffixA.length - suffixB.length) > 1) return false;
  let left = 0; let right = 0; let edits = 0;
  while (left < suffixA.length && right < suffixB.length) {
    if (suffixA[left] === suffixB[right]) { left += 1; right += 1; continue; }
    edits += 1;
    if (edits > 1) return false;
    if (suffixA.length === suffixB.length) { left += 1; right += 1; }
    else if (suffixA.length > suffixB.length) left += 1;
    else right += 1;
  }
  return edits + (left < suffixA.length || right < suffixB.length ? 1 : 0) <= 1;
}

function totalFor(agents: AgentProductivity[], key: "calls" | "tickets" | "followUpsDue") {
  return agents.reduce((total, agent) => total + agent[key], 0);
}

function TeamAverageComparison({ agent, team }: { agent: AgentProductivity; team: AgentProductivity[] }) {
  const metrics = [
    { label: "Calls", value: agent.calls, average: team.reduce((sum, item) => sum + item.calls, 0) / team.length },
    { label: "Tickets", value: agent.tickets, average: team.reduce((sum, item) => sum + item.tickets, 0) / team.length },
    { label: "Follow-ups due", value: agent.followUpsDue, average: team.reduce((sum, item) => sum + item.followUpsDue, 0) / team.length },
  ];

  return <Card className="h-full p-4 sm:p-5">
    <div className="flex items-start gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><BarChart3 size={17} /></span>
      <div><h3 className="font-semibold text-primary">Your performance vs team</h3><p className="mt-1 text-xs text-secondary">Live average across {team.length} {team.length === 1 ? "agent" : "agents"} in the sheet.</p></div>
    </div>
    <div className="mt-5 space-y-5">
      {metrics.map(({ label, value, average }) => {
        const scale = Math.max(value, average, 1);
        return <div key={label}>
          <div className="mb-2 flex items-baseline justify-between gap-3"><p className="text-sm font-medium text-primary">{label}</p><p className="text-xs tabular-nums text-secondary">You <strong className="text-primary">{value}</strong><span className="px-1.5 text-muted">·</span>Team avg <strong className="text-primary">{average.toFixed(1)}</strong></p></div>
          <div className="space-y-1.5" role="img" aria-label={`${label}: you ${value}, team average ${average.toFixed(1)}`}>
            <div className="h-2 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(value > 0 ? 3 : 0, (value / scale) * 100)}%` }} /></div>
            <div className="h-2 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-info-soft" style={{ width: `${Math.max(average > 0 ? 3 : 0, (average / scale) * 100)}%` }} /></div>
          </div>
        </div>;
      })}
    </div>
    <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t border-default pt-3 text-[11px] text-secondary"><span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-brand" />You</span><span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-info-soft" />Team average</span></div>
  </Card>;
}

function AgentCard({ agent }: { agent: AgentProductivity }) {
  const ticketBreakdown = [
    ["Clinic inbound", agent.clinicInboundTickets],
    ["Clinic outbound", agent.clinicOutboundTickets],
    ["Confirmation", agent.confirmationTickets],
    ["Retention / other", agent.retentionTickets],
  ] as const;
  return <Card className="overflow-hidden">
    <div className="flex items-start justify-between gap-3 border-b border-default px-4 py-4 sm:px-5">
      <div className="min-w-0"><h3 className="truncate font-semibold text-primary">{agent.loginName}</h3><p className="mt-1 truncate text-xs text-muted">Login {agent.loginTime || "—"} <span className="px-1">·</span> Last call {agent.lastCall || "—"}</p></div>
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-strong"><PhoneCall size={13} />{agent.calls} calls</span>
    </div>
    <div className="grid grid-cols-3 divide-x divide-default">
      <div className="px-3 py-3 sm:px-4"><p className="text-[11px] text-muted">Inbound</p><p className="mt-1 text-lg font-semibold tabular-nums text-primary">{agent.inboundCalls}</p><p className="text-[10px] text-muted">Talk {agent.talkTime || "—"}</p></div>
      <div className="px-3 py-3 sm:px-4"><p className="text-[11px] text-muted">Outbound</p><p className="mt-1 text-lg font-semibold tabular-nums text-primary">{agent.outboundCalls}</p><p className="text-[10px] text-muted">Avg IB {agent.averageInboundTalkTime || "—"}</p></div>
      <div className="px-3 py-3 sm:px-4"><p className="text-[11px] text-muted">Tickets today</p><p className="mt-1 text-lg font-semibold tabular-nums text-primary">{agent.tickets}</p><p className="text-[10px] text-muted">Created today</p></div>
    </div>
    <div className="border-t border-default px-4 py-3 sm:px-5">
      <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><CalendarClock size={15} className="text-brand" /><p className="text-xs font-semibold text-primary">Follow-ups due</p></div><p className="text-sm font-semibold tabular-nums text-primary">{agent.followUpsDue} <span className="font-normal text-muted">· {agent.followUpsAttempted} attempted</span></p></div>
      <div className="mt-1 flex justify-between pl-[23px] text-[10px] text-muted"><span>DNPU (no customer talk): {agent.followUpsDnpu}</span><span>Ticket mix: {ticketBreakdown.filter(([, count]) => count > 0).map(([label, count]) => `${label} ${count}`).join(" · ") || "No tickets"}</span></div>
    </div>
    <div className="grid grid-cols-4 border-t border-default bg-subtle/40 text-center">
      {[{ label: "Tea", value: agent.teaBreak, icon: Coffee }, { label: "Lunch", value: agent.lunchBreak, icon: Utensils }, { label: "Follow-up", value: agent.followUpBreak, icon: Activity }, { label: "Total break", value: agent.totalBreak, icon: null }].map(({ label, value, icon: Icon }) => <div key={label} className="min-w-0 border-r border-default px-1.5 py-3 last:border-r-0 sm:px-2"><p className="flex items-center justify-center gap-1 text-[10px] text-muted">{Icon && <Icon size={12} />}{label}</p><p className="mt-1 truncate text-xs font-semibold tabular-nums text-primary">{value || "00:00:00"}</p></div>)}
    </div>
  </Card>;
}

export function AgentProductivityDashboard({ employee }: { employee: Employee }) {
  const [data, setData] = useState<AgentProductivityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [externalMatchKeys, setExternalMatchKeys] = useState<string[] | null>(null);
  const [externalRosterError, setExternalRosterError] = useState(false);

  useEffect(() => {
    if (employee.role !== "outsource-agent") return;
    const controller = new AbortController();
    void fetch(`${dataSources.internalApi.baseUrl}/dashboard/external-productivity-agents`, { credentials: "include", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load the authorized productivity roster.");
        const result = await response.json() as { data?: string[] };
        if (!Array.isArray(result.data)) throw new Error("The authorized productivity roster is invalid.");
        setExternalMatchKeys(result.data);
        setExternalRosterError(false);
      })
      .catch(() => { if (!controller.signal.aborted) { setExternalMatchKeys([]); setExternalRosterError(true); } });
    return () => controller.abort();
  }, [employee.role]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const refresh = () => {
      setLoading(true);
      void loadAgentProductivity(controller.signal)
        .then((result) => { if (active) { setData(result); setError(false); } })
        .catch(() => { if (active && !controller.signal.aborted) setError(true); })
        .finally(() => { if (active && !controller.signal.aborted) setLoading(false); });
    };
    refresh();
    const timer = window.setInterval(refresh, refreshIntervalMs);
    return () => { active = false; controller.abort(); window.clearInterval(timer); };
  }, [refreshKey]);

  const agents = useMemo(() => {
    const rows = data?.agents ?? [];
    if (employee.role === "sales-agent") return rows.filter((agent) => belongsToEmployee(agent, employee));
    if (employee.role === "outsource-agent") {
      const allowed = new Set(externalMatchKeys ?? []);
      return rows.filter((agent) => allowed.has(normalizeAgentLogin(agent.loginName)));
    }
    return rows;
  }, [data, employee, externalMatchKeys]);
  const teamAgents = data?.agents ?? [];
  if (!salesRoles.has(employee.role)) return null;

  const isOwnView = employee.role === "sales-agent";
  const isExternalView = employee.role === "outsource-agent";
  const kpis = [
    { label: isOwnView ? "My calls" : isExternalView ? "External calls" : "Team calls", value: totalFor(agents, "calls"), icon: PhoneCall, tone: "bg-brand-soft text-brand-strong" },
    { label: "Tickets", value: totalFor(agents, "tickets"), icon: Activity, tone: "bg-info-soft text-info" },
    { label: "Follow-ups due", value: totalFor(agents, "followUpsDue"), icon: CalendarClock, tone: "bg-warning-soft text-warning" },
    { label: isOwnView ? "My login" : isExternalView ? "External agents logged in" : "Agents logged in", value: isOwnView ? agents[0]?.loginTime || "—" : agents.length, icon: Headphones, tone: "bg-subtle text-secondary" },
  ];

  return <section aria-labelledby="agent-productivity-heading" className="space-y-4">
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-4 border-b border-default px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.12em] text-brand-strong">{isExternalView ? "External partner activity" : "Live team activity"}</p><h2 id="agent-productivity-heading" className="mt-1 text-xl font-semibold tracking-[-0.025em] text-primary">{isOwnView ? "My productivity today" : isExternalView ? "External productivity today" : "Agent productivity today"}</h2><p className="mt-1 text-sm text-secondary">{isOwnView ? "Your calls, tickets, follow-ups, and break time." : isExternalView ? "Live activity for accounts outside the Supertails email domains." : "Live call and ticket activity for each logged-in agent."}</p><p className="mt-2 text-xs text-muted">{data?.reportDate || "Loading report date…"}{data?.updatedAt ? ` · ${data.updatedAt}` : ""}</p></div>
        <div className="flex shrink-0 flex-wrap gap-2 self-start sm:self-auto"><button type="button" onClick={() => setRefreshKey((key) => key + 1)} disabled={loading} aria-label="Refresh agent productivity" className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-[var(--radius-control)] border border-default bg-elevated px-3 text-secondary transition-colors hover:bg-hover hover:text-primary disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>{!isExternalView && <a href={workbookUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-default bg-elevated px-3 text-sm font-semibold text-secondary transition-colors hover:bg-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">Open source sheet <ArrowUpRight size={16} /></a>}</div>
      </div>
      {error && <p role="status" className="border-b border-warning/30 bg-warning-soft px-5 py-2 text-xs text-warning sm:px-6">The productivity sheet couldn’t be refreshed. Showing the last available data.</p>}
      <div className="grid gap-px bg-default sm:grid-cols-2 xl:grid-cols-4">{kpis.map(({ label, value, icon: Icon, tone }) => <div key={label} className="flex items-center gap-3 bg-surface px-5 py-4 sm:px-6"><span className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}><Icon size={18} /></span><div className="min-w-0"><p className="truncate text-xs text-secondary">{label}</p><p className="mt-0.5 text-xl font-semibold tabular-nums text-primary">{value ?? (loading ? <LoaderCircle size={17} className="animate-spin" /> : "—")}</p></div></div>)}</div>
      <div className="p-4 sm:p-5">
        {agents.length ? isOwnView && teamAgents.length ? <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(300px,0.9fr)]"><AgentCard agent={agents[0]!} /><TeamAverageComparison agent={agents[0]!} team={teamAgents} /></div> : <div className="grid gap-4 xl:grid-cols-2">{agents.map((agent) => <AgentCard key={agent.loginName} agent={agent} />)}</div> : <div className="rounded-lg border border-dashed border-default px-5 py-8 text-center text-sm text-secondary">{externalRosterError ? "Authorized productivity accounts could not be matched. Contact an administrator." : employee.role === "outsource-agent" && externalMatchKeys === null ? "Loading authorized productivity accounts…" : loading ? "Loading live agent productivity…" : isOwnView ? "Your login isn’t listed in the live productivity sheet yet." : "No agents are currently listed in the live productivity sheet."}</div>}
        <p className="mt-4 border-t border-default pt-3 text-xs leading-5 text-muted">Source: “Agent Productivity (Live)” in the CX Clinic Dashboard workbook. Refreshes automatically every 2 minutes. Break totals include tea, lunch, and follow-up breaks; meeting and other AUX time are excluded by the source sheet.</p>
      </div>
    </Card>
  </section>;
}
