import { AlertTriangle, CalendarCheck2, Hospital, UsersRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Card } from "../ui/Card";
import { dataSources } from "../../config/data-sources";
import { loadTodaySnapshot, type TodaySnapshotData } from "../../features/dashboard/today-snapshot.service";

interface Summary { bookings: { total: number; cancelled: number } | null; escalations: { total: number; breached: number }; agents: { active: number }; clinics: { active: number } }
type BookingAgentType = "inhouse" | "outsource";
type BookingFilter = "all" | BookingAgentType;
type BookingAgentTypes = Record<string, BookingAgentType>;

function normalizeAgent(value: string) { return value.toLocaleLowerCase().replace(/[^a-z0-9]/g, ""); }

export function OperationalSummary() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [todaySnapshot, setTodaySnapshot] = useState<TodaySnapshotData | null>(null);
  const [bookingAgentTypes, setBookingAgentTypes] = useState<BookingAgentTypes | null>(null);
  const [bookingFilter, setBookingFilter] = useState<BookingFilter>("all");
  const [error, setError] = useState(false);
  useEffect(() => { let active = true; fetch(dataSources.internalApi.dashboardSummary, { credentials: "include" }).then(async (response) => { if (!response.ok) throw new Error(); return response.json() as Promise<{ data: Summary }>; }).then((result) => { if (active) setSummary(result.data); }).catch(() => { if (active) setError(true); }); return () => { active = false; }; }, []);
  useEffect(() => { let active = true; const controller = new AbortController(); const refresh = () => { void loadTodaySnapshot(controller.signal).then((result) => { if (active) setTodaySnapshot(result); }).catch(() => undefined); }; refresh(); const interval = window.setInterval(refresh, 2 * 60 * 1000); return () => { active = false; controller.abort(); window.clearInterval(interval); }; }, []);
  useEffect(() => { let active = true; const controller = new AbortController(); fetch(dataSources.internalApi.bookingAgentTypes, { credentials: "include", signal: controller.signal }).then(async (response) => { if (!response.ok) throw new Error(); return response.json() as Promise<{ data: { key: string; type: BookingAgentType }[] }>; }).then((result) => { if (active) setBookingAgentTypes(Object.fromEntries(result.data.map(({ key, type }) => [key, type]))); }).catch(() => { if (active) setBookingAgentTypes(null); }); return () => { active = false; controller.abort(); }; }, []);
  if (error && !todaySnapshot) return <p className="text-xs text-muted">Live operational metrics are temporarily unavailable.</p>;
  const filteredBookingTotal = bookingFilter === "all" ? todaySnapshot?.total : todaySnapshot?.clinicStaff.reduce((total, staff) => total + (bookingAgentTypes?.[normalizeAgent(staff.email)] === bookingFilter ? staff.count : 0), 0);
  const cards = [
    { label: "Escalations today", value: summary?.escalations.total, detail: `${summary?.escalations.breached ?? 0} SLA breached`, icon: AlertTriangle },
    { label: "Active agents", value: summary?.agents.active, detail: "Platform accounts", icon: UsersRound },
    { label: "Active clinics", value: summary?.clinics.active, detail: "Operational network", icon: Hospital },
  ];
  return <section aria-label="Live operational summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    <Card className="p-5"><div className="flex items-center justify-between gap-2"><p className="text-sm font-medium text-secondary">Bookings today</p><CalendarCheck2 size={18} className="shrink-0 text-brand" /></div><p className="mt-3 text-2xl font-semibold tabular-nums text-primary">{filteredBookingTotal ?? "—"}</p><div className="mt-2 flex items-center justify-between gap-2"><p className="text-xs text-muted">{bookingFilter === "all" ? "Agent bookings · live sheet" : `Bookings by ${bookingFilter === "inhouse" ? "in-house" : "outsourced"} agents`}</p><label className="sr-only" htmlFor="booking-agent-filter">Filter bookings by agent type</label><select id="booking-agent-filter" value={bookingFilter} onChange={(event) => setBookingFilter(event.target.value as BookingFilter)} disabled={!bookingAgentTypes} className="rounded-md border border-default bg-surface px-2 py-1 text-xs text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><option value="all">All agents</option><option value="inhouse">In-house</option><option value="outsource">Outsourced</option></select></div></Card>
    {cards.map(({ label, value, detail, icon: Icon }) => <Card key={label} className="p-5"><div className="flex items-center justify-between"><p className="text-sm font-medium text-secondary">{label}</p><Icon size={18} className="text-brand" /></div><p className="mt-3 text-2xl font-semibold tabular-nums text-primary">{value ?? "—"}</p><p className="mt-1 text-xs text-muted">{detail}</p></Card>)}
  </section>;
}
