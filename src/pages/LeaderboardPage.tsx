import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowDownWideNarrow, Award, CalendarCheck2, CircleAlert, RefreshCw, TicketCheck, Trophy } from "lucide-react";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { dataSources } from "../config/data-sources";
import { loadMonthlyLeaderboard, type MonthlyAgentPerformance, type MonthlyLeaderboardData } from "../features/dashboard/monthly-shows.service";

const refreshMs = 2 * 60 * 1000;

async function loadAgentNames(signal: AbortSignal) {
  const response = await fetch(`${dataSources.internalApi.baseUrl}/dashboard/leaderboard-agents`, { credentials: "include", signal });
  if (!response.ok) throw new Error("Could not load the agent directory.");
  const result = await response.json() as { data?: Array<{ email: string; displayName: string }> };
  return new Map((result.data ?? []).map((agent) => [agent.email.toLowerCase(), agent.displayName]));
}

function agentLabel(email: string, names: Map<string, string>) {
  return names.get(email.toLowerCase()) ?? email;
}

function MetricCard({ label, value, icon: Icon, hint }: { label: string; value: string; icon: typeof Activity; hint: string }) {
  return <Card className="flex items-center gap-3 p-4"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong"><Icon size={19} /></span><div className="min-w-0"><p className="text-xs text-secondary">{label}</p><p className="mt-0.5 text-xl font-semibold tabular-nums text-primary">{value}</p><p className="mt-0.5 truncate text-[11px] text-muted">{hint}</p></div></Card>;
}

function podiumStyle(index: number) {
  return index === 0 ? "border-brand/40 bg-brand-soft" : "border-default bg-surface";
}

export function LeaderboardPage() {
  const [data, setData] = useState<MonthlyLeaderboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [agentNames, setAgentNames] = useState<Map<string, string>>(() => new Map());
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const refresh = () => {
      setLoading(true);
      void loadMonthlyLeaderboard(controller.signal)
        .then(async (result) => {
          const names = await loadAgentNames(controller.signal).catch(() => new Map<string, string>());
          if (active) { setData(result); setAgentNames(names); setError(""); }
        })
        .catch((cause) => { if (active && !controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load the leaderboard."); })
        .finally(() => { if (active && !controller.signal.aborted) setLoading(false); });
    };
    refresh();
    const timer = window.setInterval(refresh, refreshMs);
    return () => { active = false; controller.abort(); window.clearInterval(timer); };
  }, [refreshKey]);

  const ranked = useMemo(() => [...(data?.agents ?? [])].sort((a, b) => b.shows - a.shows || b.appointmentsCreated - a.appointmentsCreated || a.email.localeCompare(b.email)), [data]);
  const totalShows = ranked.reduce((sum, agent) => sum + agent.shows, 0);
  const totalAppointments = ranked.reduce((sum, agent) => sum + agent.appointmentsCreated, 0);
  const averageShows = ranked.length ? (totalShows / ranked.length).toFixed(1) : "0.0";
  const leader = ranked[0];

  return <div className="space-y-6">
    <PageHeader eyebrow="Team performance" title="Leaderboard" description="Month-to-date agent results, ranked by appointments shown. Data refreshes automatically every two minutes." action={<button type="button" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-default bg-elevated px-3 text-sm font-semibold text-secondary hover:bg-hover disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><RefreshCw size={15} className={loading ? "animate-spin" : ""} />Refresh</button>} />

    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-error-border bg-error-soft p-4 text-sm text-error"><CircleAlert size={17} className="mt-0.5 shrink-0" /><span>{error}</span></div>}

    {data && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-default bg-subtle/50 px-4 py-3 text-xs text-secondary"><span className="font-semibold text-primary">MTD period: {data.period}</span><span>Source updated {data.updatedAt}</span></div>}

    {loading && !data ? <Card className="p-8 text-center text-sm text-secondary">Loading the live MTD leaderboard…</Card> : !ranked.length ? <Card className="p-8 text-center text-sm text-secondary">No agent MTD records are available right now.</Card> : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="MTD shows" value={totalShows.toLocaleString()} icon={CalendarCheck2} hint="Appointments marked as shown" />
        <MetricCard label="Agents on leaderboard" value={ranked.length.toLocaleString()} icon={Activity} hint="All agents listed in Agent_Perf_V2" />
        <MetricCard label="Average shows per agent" value={averageShows} icon={ArrowDownWideNarrow} hint="Current month-to-date average" />
        <MetricCard label="MTD appointments created" value={totalAppointments.toLocaleString()} icon={TicketCheck} hint="Appointments created from tickets" />
      </div>

      {ranked.length > 0 && <section aria-labelledby="leaderboard-top-heading" className="space-y-3"><div><h2 id="leaderboard-top-heading" className="text-lg font-semibold text-primary">Leading agents</h2><p className="mt-1 text-sm text-secondary">Ranked by MTD shows.</p></div><div className="grid gap-3 md:grid-cols-3">{ranked.slice(0, 3).map((agent, index) => <Card key={agent.email} className={`relative overflow-hidden border p-4 ${podiumStyle(index)}`}><div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-sm font-bold text-primary">{index === 0 ? <Trophy size={17} className="text-amber-600" /> : `#${index + 1}`}</span><div className="min-w-0"><p className="truncate text-sm font-semibold text-primary" title={agent.email}>{agentLabel(agent.email, agentNames)}</p><p className="mt-1 text-xs text-secondary">{agent.appointmentsCreated} appointments created · {agent.tickets} tickets</p></div></div><span className="shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-bold tabular-nums text-primary">{agent.shows} shows</span></div><div className="mt-4 h-2 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(3, (agent.shows / Math.max(leader?.shows ?? 1, 1)) * 100)}%` }} /></div></Card>)}</div></section>}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-default p-5"><div><h2 className="text-lg font-semibold text-primary">All agents</h2><p className="mt-1 text-sm text-secondary">Every agent in the MTD sheet, including agents with zero shows.</p></div><p className="text-xs text-muted">Sorted by shows, then appointments created</p></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-subtle text-xs uppercase tracking-wide text-muted"><tr><th scope="col" className="px-4 py-3">Rank</th><th scope="col" className="px-4 py-3">Agent</th><th scope="col" className="px-4 py-3 text-right">MTD shows</th><th scope="col" className="px-4 py-3 text-right">Appointments created</th><th scope="col" className="px-4 py-3 text-right">Scheduled</th><th scope="col" className="px-4 py-3 text-right">Tickets</th><th scope="col" className="px-4 py-3 text-right">Connect rate</th><th scope="col" className="px-4 py-3 text-right">Qualified</th></tr></thead><tbody>{ranked.map((agent: MonthlyAgentPerformance, index) => <tr key={agent.email} className="border-t border-default hover:bg-hover/60"><td className="px-4 py-3 font-semibold tabular-nums text-muted">{index + 1}</td><th scope="row" className="max-w-[300px] truncate px-4 py-3 font-medium text-primary" title={agent.email}>{agentLabel(agent.email, agentNames)}</th><td className="px-4 py-3 text-right font-bold tabular-nums text-primary">{agent.shows}</td><td className="px-4 py-3 text-right tabular-nums text-primary">{agent.appointmentsCreated}</td><td className="px-4 py-3 text-right tabular-nums text-primary">{agent.scheduled}</td><td className="px-4 py-3 text-right tabular-nums text-primary">{agent.tickets}</td><td className="px-4 py-3 text-right tabular-nums text-primary">{agent.connectRate || "0%"}</td><td className="px-4 py-3 text-right tabular-nums text-primary">{agent.qualified}</td></tr>)}</tbody></table></div>
        <div className="flex items-start gap-2 border-t border-default px-5 py-3 text-xs leading-5 text-muted"><Award size={15} className="mt-0.5 shrink-0 text-brand" /><p>MTD shows use the “Show (appt date)” metric from the CX Clinic Dashboard workbook’s Agent_Perf_V2 sheet.</p></div>
      </Card>
    </>}
  </div>;
}
