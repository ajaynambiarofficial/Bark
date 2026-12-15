import { useEffect, useMemo, useState } from "react";
import { Activity, CalendarCheck2, CircleAlert, Headphones, PhoneCall, RefreshCw, TicketCheck } from "lucide-react";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { dataSources } from "../config/data-sources";
import { loadAgentProductivity, normalizeAgentLogin, type AgentProductivity } from "../features/dashboard/agent-productivity.service";
import { loadMonthlyLeaderboard, type MonthlyAgentPerformance, type MonthlyLeaderboardData } from "../features/dashboard/monthly-shows.service";
import { loadTodaySnapshot, type TodaySnapshotData } from "../features/dashboard/today-snapshot.service";

const refreshMs = 2 * 60 * 1000;
type SortKey = "shows" | "appointmentsCreated" | "calls" | "todayBookings";
interface AgentDirectoryEntry { email: string; displayName: string }
interface AgentStatRow {
  email: string;
  displayName: string;
  monthly?: MonthlyAgentPerformance;
  live?: AgentProductivity;
  todayBookings: number;
}

async function loadAgentDirectory(signal: AbortSignal): Promise<AgentDirectoryEntry[]> {
  const response = await fetch(`${dataSources.internalApi.baseUrl}/dashboard/leaderboard-agents`, { credentials: "include", signal });
  if (!response.ok) throw new Error("Agent names could not be loaded.");
  const result = await response.json() as { data?: AgentDirectoryEntry[] };
  return result.data ?? [];
}

function displayEmail(email: string) {
  return email.trim().toLocaleLowerCase();
}

function makeRows(monthly: MonthlyLeaderboardData | null, live: AgentProductivity[] | null, today: TodaySnapshotData | null, directory: AgentDirectoryEntry[]): AgentStatRow[] {
  const rows = new Map<string, AgentStatRow>();
  const byEmail = new Map(directory.map((entry) => [displayEmail(entry.email), entry]));
  const ensure = (email: string, displayName?: string) => {
    const normalizedEmail = displayEmail(email);
    const key = normalizedEmail || `agent:${normalizeAgentLogin(displayName ?? email)}`;
    let row = rows.get(key);
    if (!row) {
      const profile = byEmail.get(normalizedEmail);
      row = { email: normalizedEmail, displayName: profile?.displayName ?? displayName ?? normalizedEmail, todayBookings: 0 };
      rows.set(key, row);
    } else if (displayName && row.displayName === row.email) row.displayName = displayName;
    return row;
  };

  directory.forEach((entry) => ensure(entry.email, entry.displayName));
  monthly?.agents.forEach((agent) => { ensure(agent.email).monthly = agent; });
  today?.clinicStaff.forEach((staff) => { ensure(staff.email).todayBookings = staff.count; });
  live?.forEach((agent) => {
    const normalizedName = normalizeAgentLogin(agent.loginName);
    const matched = directory.find((entry) => normalizeAgentLogin(entry.displayName) === normalizedName);
    const row = matched ? ensure(matched.email, matched.displayName) : ensure(`live:${normalizedName}`, agent.loginName);
    row.live = agent;
  });
  return [...rows.values()];
}

function MetricCard({ label, value, hint, icon: Icon }: { label: string; value: string; hint: string; icon: typeof Activity }) {
  return <Card className="flex items-center gap-3 p-4"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Icon size={19} /></span><div className="min-w-0"><p className="text-xs text-secondary">{label}</p><p className="mt-0.5 text-xl font-semibold tabular-nums text-primary">{value}</p><p className="mt-0.5 truncate text-[11px] text-muted">{hint}</p></div></Card>;
}

function number(value: number | undefined) { return (value ?? 0).toLocaleString(); }
function text(value: string | undefined) { return value || "—"; }

export function AgentStatsPage() {
  const [monthly, setMonthly] = useState<MonthlyLeaderboardData | null>(null);
  const [live, setLive] = useState<AgentProductivity[] | null>(null);
  const [today, setToday] = useState<TodaySnapshotData | null>(null);
  const [directory, setDirectory] = useState<AgentDirectoryEntry[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("shows");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const refresh = () => {
      setLoading(true);
      const tasks = [
        loadMonthlyLeaderboard(controller.signal),
        loadAgentProductivity(controller.signal),
        loadTodaySnapshot(controller.signal),
        loadAgentDirectory(controller.signal),
      ] as const;
      void Promise.allSettled(tasks).then((results) => {
        if (!active) return;
        const failures: string[] = [];
        const [monthlyResult, liveResult, todayResult, directoryResult] = results;
        if (monthlyResult.status === "fulfilled") setMonthly(monthlyResult.value); else failures.push("MTD bookings and shows");
        if (liveResult.status === "fulfilled") setLive(liveResult.value.agents); else failures.push("live calls, tickets, and breaks");
        if (todayResult.status === "fulfilled") setToday(todayResult.value); else failures.push("today’s bookings");
        if (directoryResult.status === "fulfilled") setDirectory(directoryResult.value); else failures.push("agent names");
        setErrors(failures);
      }).finally(() => { if (active && !controller.signal.aborted) setLoading(false); });
    };
    refresh();
    const timer = window.setInterval(refresh, refreshMs);
    return () => { active = false; controller.abort(); window.clearInterval(timer); };
  }, [refreshKey]);

  const rows = useMemo(() => {
    const all = makeRows(monthly, live, today, directory);
    const query = search.trim().toLocaleLowerCase();
    const filtered = query ? all.filter((row) => row.displayName.toLocaleLowerCase().includes(query) || row.email.toLocaleLowerCase().includes(query)) : all;
    return filtered.sort((a, b) => {
      const get = (row: AgentStatRow) => sortBy === "shows" ? row.monthly?.shows ?? 0 : sortBy === "appointmentsCreated" ? row.monthly?.appointmentsCreated ?? 0 : sortBy === "calls" ? row.live?.calls ?? 0 : row.todayBookings;
      return get(b) - get(a) || a.displayName.localeCompare(b.displayName);
    });
  }, [directory, live, monthly, search, sortBy, today]);

  const allRows = useMemo(() => makeRows(monthly, live, today, directory), [directory, live, monthly, today]);
  const sum = (select: (row: AgentStatRow) => number) => allRows.reduce((total, row) => total + select(row), 0);

  return <div className="space-y-6">
    <PageHeader eyebrow="Team performance" title="Agent Stats" description="A live view of each sales agent’s MTD bookings, calls, tickets, follow-ups, and break time." action={<button type="button" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-default bg-elevated px-3 text-sm font-semibold text-secondary hover:bg-hover disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><RefreshCw size={15} className={loading ? "animate-spin" : ""} />Refresh</button>} />

    {errors.length > 0 && <div role="status" className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-soft p-4 text-sm text-warning"><CircleAlert size={17} className="mt-0.5 shrink-0" /><p>Some data sources could not refresh: {errors.join(", ")}. The remaining available stats are still shown.</p></div>}
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-default bg-subtle/50 px-4 py-3 text-xs text-secondary"><span className="font-semibold text-primary">{monthly?.period ?? "Month to date"}{monthly?.updatedAt ? ` · Sheet updated ${monthly.updatedAt}` : ""}</span><span>Live sheets refresh automatically every 2 minutes.</span></div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
      <MetricCard label="Sales agents" value={number(allRows.length)} hint="In the active roster or source data" icon={Activity} />
      <MetricCard label="Today bookings" value={number(sum((row) => row.todayBookings))} hint="Today Snapshot" icon={CalendarCheck2} />
      <MetricCard label="MTD appointments" value={number(sum((row) => row.monthly?.appointmentsCreated ?? 0))} hint="Appointments created" icon={TicketCheck} />
      <MetricCard label="MTD shows" value={number(sum((row) => row.monthly?.shows ?? 0))} hint="Appointments marked shown" icon={CalendarCheck2} />
      <MetricCard label="Calls today" value={number(sum((row) => row.live?.calls ?? 0))} hint="Inbound + outbound" icon={PhoneCall} />
      <MetricCard label="Live tickets" value={number(sum((row) => row.live?.tickets ?? 0))} hint="Created today" icon={Headphones} />
    </div>

    {loading && allRows.length === 0 ? <Card className="p-8 text-center text-sm text-secondary">Loading team agent stats…</Card> : <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-default p-5 sm:flex-row sm:items-end sm:justify-between"><div><h2 className="text-lg font-semibold text-primary">All sales agents</h2><p className="mt-1 text-sm text-secondary">MTD sales outcomes and today’s live activity, per agent.</p></div><div className="grid gap-2 sm:grid-cols-[minmax(210px,1fr)_220px]"><label className="sr-only" htmlFor="agent-stats-search">Search agents</label><input id="agent-stats-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search agents" className="min-h-10 rounded-lg border border-input bg-input px-3 text-sm text-primary placeholder:text-muted" /><label className="sr-only" htmlFor="agent-stats-sort">Sort agents by</label><select id="agent-stats-sort" value={sortBy} onChange={(event) => setSortBy(event.target.value as SortKey)} className="min-h-10 rounded-lg border border-input bg-input px-3 text-sm text-primary"><option value="shows">Sort: MTD shows</option><option value="appointmentsCreated">Sort: MTD appointments</option><option value="calls">Sort: Live calls</option><option value="todayBookings">Sort: Today bookings</option></select></div></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[2600px] text-left text-xs"><thead className="sticky top-0 z-10 bg-subtle text-[10px] uppercase tracking-wide text-muted"><tr><th scope="col" className="sticky left-0 z-20 bg-subtle px-3 py-3">Agent</th><th scope="col" className="px-3 py-3 text-right">Today bookings</th><th scope="col" className="px-3 py-3 text-right">MTD tickets</th><th scope="col" className="px-3 py-3 text-right">Attempts</th><th scope="col" className="px-3 py-3 text-right">Attempt %</th><th scope="col" className="px-3 py-3 text-right">Connected</th><th scope="col" className="px-3 py-3 text-right">Connect rate</th><th scope="col" className="px-3 py-3 text-right">Qualified</th><th scope="col" className="px-3 py-3 text-right">Lost</th><th scope="col" className="px-3 py-3 text-right">Appts created</th><th scope="col" className="px-3 py-3 text-right">Fee collected</th><th scope="col" className="px-3 py-3 text-right">Fee pending</th><th scope="col" className="px-3 py-3 text-right">Bookings on ticket</th><th scope="col" className="px-3 py-3 text-right">Unmapped</th><th scope="col" className="px-3 py-3 text-right">Scheduled</th><th scope="col" className="px-3 py-3 text-right">Scheduled fee collected</th><th scope="col" className="px-3 py-3 text-right">Scheduled fee pending</th><th scope="col" className="px-3 py-3 text-right">MTD shows</th><th scope="col" className="px-3 py-3 text-right">Calls live</th><th scope="col" className="px-3 py-3 text-right">Inbound / outbound</th><th scope="col" className="px-3 py-3 text-right">Tickets live</th><th scope="col" className="px-3 py-3 text-right">Ticket mix IB / OB / confirm / retention</th><th scope="col" className="px-3 py-3 text-right">Follow-ups due / attempted</th><th scope="col" className="px-3 py-3 text-right">DNPU</th><th scope="col" className="px-3 py-3 text-right">Login / last call</th><th scope="col" className="px-3 py-3 text-right">Talk / avg IB</th><th scope="col" className="px-3 py-3 text-right">Tea / lunch / follow-up / meeting / other / total breaks (time · count)</th></tr></thead><tbody>{rows.map((row) => <tr key={row.email || row.displayName} className="border-t border-default hover:bg-hover/50"><th scope="row" className="sticky left-0 z-[1] min-w-[210px] bg-surface px-3 py-3 text-left"><span className="block truncate text-xs font-semibold text-primary" title={row.displayName}>{row.displayName}</span><span className="mt-0.5 block truncate text-[10px] font-normal text-muted" title={row.email}>{row.email.startsWith("live:") ? "Live activity" : row.email}</span></th><td className="px-3 py-3 text-right font-semibold tabular-nums">{number(row.todayBookings)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.tickets)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.attempted)}</td><td className="px-3 py-3 text-right tabular-nums">{text(row.monthly?.attemptedRate)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.connected)}</td><td className="px-3 py-3 text-right tabular-nums">{text(row.monthly?.connectRate)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.qualified)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.lost)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.appointmentsCreated)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.bookingFeeCollected)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.bookingFeeNotCollected)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.bookingsOnTicket)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.unmappedBookings)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.scheduled)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.scheduledFeeCollected)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.monthly?.scheduledFeeNotCollected)}</td><td className="px-3 py-3 text-right font-semibold tabular-nums text-brand-strong">{number(row.monthly?.shows)}</td><td className="px-3 py-3 text-right font-semibold tabular-nums">{number(row.live?.calls)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.live?.inboundCalls)} / {number(row.live?.outboundCalls)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.live?.tickets)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.live?.clinicInboundTickets)} / {number(row.live?.clinicOutboundTickets)} / {number(row.live?.confirmationTickets)} / {number(row.live?.retentionTickets)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.live?.followUpsDue)} / {number(row.live?.followUpsAttempted)}</td><td className="px-3 py-3 text-right tabular-nums">{number(row.live?.followUpsDnpu)}</td><td className="px-3 py-3 text-right tabular-nums">{text(row.live?.loginTime)} / {text(row.live?.lastCall)}</td><td className="px-3 py-3 text-right tabular-nums">{text(row.live?.talkTime)} / {text(row.live?.averageInboundTalkTime)}</td><td className="max-w-[520px] px-3 py-3 text-right tabular-nums">Tea {text(row.live?.teaBreak)} · {number(row.live?.teaBreakCount)} / Lunch {text(row.live?.lunchBreak)} · {number(row.live?.lunchBreakCount)} / Follow-up {text(row.live?.followUpBreak)} · {number(row.live?.followUpBreakCount)} / Meeting {text(row.live?.meetingBreak)} · {number(row.live?.meetingBreakCount)} / Other {text(row.live?.otherAuxBreak)} · {number(row.live?.otherAuxBreakCount)} / Total {text(row.live?.totalBreak)} · {number(row.live?.totalBreakCount)}</td></tr>)}</tbody></table></div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-default px-5 py-3 text-[11px] text-muted"><span>MTD source: Agent_Perf_V2 · today source: Today Snapshot · live source: Agent Productivity (Live).</span><span>{rows.length} agents shown</span></div>
    </Card>}
  </div>;
}
