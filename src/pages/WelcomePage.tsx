import { ArrowRight, Building2, CircleUserRound, Headphones, RefreshCw, ShieldCheck, UsersRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { profileAvatarUrl } from "../auth/avatar";
import { Avatar } from "../components/ui/Avatar";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { roleDefinitions } from "../data/employees";
import { TodaySnapshot } from "../components/dashboard/TodaySnapshot";
import { BookingGoalTracker } from "../components/dashboard/BookingGoalTracker";
import { OperationalSummary } from "../components/dashboard/OperationalSummary";
import { MyAgentGoals } from "../components/dashboard/MyAgentGoals";
import { AgentProductivityDashboard } from "../components/dashboard/AgentProductivityDashboard";
import { loadMyRoster, type RosterDay } from "../features/dashboard/roster.service";
import { BookingAgentFilterProvider } from "../features/dashboard/BookingAgentFilterContext";

const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";

function getGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function CallQualityScore() {
  return (
    <section
      className="flex w-[min(17rem,calc(100vw-5rem))] items-center gap-4 rounded-[var(--radius-md)] border border-default bg-surface px-4 py-3 shadow-[var(--shadow-card)]"
      aria-labelledby="call-quality-title"
    >
      <div
        className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-strong"
        role="img"
        aria-label="Call quality score: 92 out of 100"
      >
        <span className="text-lg font-bold tabular-nums">92</span>
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <Headphones size={15} className="shrink-0 text-brand" aria-hidden="true" />
          <h2 id="call-quality-title" className="text-sm font-semibold text-primary">Call Quality</h2>
        </div>
        <p className="mt-1 text-xs font-medium text-success">Excellent · 92/100</p>
        <p className="mt-0.5 text-[11px] text-muted">8 calls reviewed · Nov MTD</p>
      </div>
    </section>
  );
}

function RosterCard({ displayName, email }: { displayName: string; email: string }) {
  const [days, setDays] = useState<RosterDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void loadMyRoster(displayName, email, controller.signal).then((result) => { setDays(result); setError(false); })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [displayName, email, refreshKey]);
  const stateTone = (day: RosterDay) => day.status === "working" ? "text-success" : day.status === "off" ? "text-muted" : day.status === "unmatched" || day.status === "ambiguous" ? "text-warning" : "text-secondary";
  return <section aria-label="My work roster" className="w-[min(19rem,calc(100vw-5rem))] rounded-[var(--radius-md)] border border-default bg-surface px-4 py-3 shadow-[var(--shadow-card)]">
    <div className="flex items-center gap-2"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-strong"><UsersRound size={15} aria-hidden="true" /></span><h2 className="text-sm font-semibold text-primary">Roster</h2><button type="button" onClick={() => setRefreshKey((key) => key + 1)} disabled={loading} aria-label="Refresh my roster" className="ml-auto grid size-8 place-items-center rounded-md text-muted hover:bg-hover hover:text-primary disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" /></button></div>
    {error ? <p role="status" className="mt-2 text-xs text-warning">Roster unavailable. Try refreshing.</p> : loading ? <p className="mt-2 text-xs text-muted">Loading today’s shifts…</p> : <div className="mt-2 space-y-1.5">{days.map((day) => <div key={day.dateKey} className="grid grid-cols-[6.8rem_minmax(0,1fr)] gap-2 text-xs"><span className="text-muted">{day.label}</span><span className={`truncate font-medium ${stateTone(day)}`} title={day.shift}>{day.shift}</span></div>)}</div>}
  </section>;
}

export function WelcomePage() {
  const { employee } = useAuth();
  const [homeHaloEnabled, setHomeHaloEnabled] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${apiBase}/public/login-settings`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() as Promise<{ data?: { homeHaloEnabled?: boolean } }> : null)
      .then((body) => { if (typeof body?.data?.homeHaloEnabled === "boolean") setHomeHaloEnabled(body.data.homeHaloEnabled); })
      .catch(() => { /* Keep the default halo if settings are temporarily unavailable. */ });
    return () => controller.abort();
  }, []);
  if (!employee) return null;
  const role = roleDefinitions[employee.role];
  const emailDomain = employee.email.trim().toLowerCase().split("@").at(-1) ?? "";
  const isStarwalkAgent = emailDomain === "starwalkspl.com";
  const isSalesAgent = employee.role === "sales-agent" && !isStarwalkAgent;
  const isOutsourceAgent = employee.role === "outsource-agent" || isStarwalkAgent;
  const canViewRoster = isSalesAgent || isOutsourceAgent;
  const firstName = employee.displayName.replace(/^Dr\.\s+/, "").split(" ")[0] ?? employee.displayName;

  return (
    <BookingAgentFilterProvider>
    <div className="space-y-7">
      <PageHeader
        eyebrow="Your workspace"
        title={`${getGreeting()}, ${firstName}.`}
        description="Welcome to Bark. Everything you need to stay connected across teams starts here."
        action={canViewRoster ? <div className="flex flex-wrap gap-2">{isSalesAgent && <CallQualityScore />}<RosterCard displayName={employee.displayName} email={employee.email} /></div> : undefined}
      />

      {isSalesAgent && <BookingGoalTracker />}

      {isSalesAgent && <MyAgentGoals />}

      {!isOutsourceAgent && <OperationalSummary />}

      {!isOutsourceAgent && (homeHaloEnabled ? <div className="home-halo-shell"><div className="home-halo-content"><TodaySnapshot /></div></div> : <TodaySnapshot />)}

      <AgentProductivityDashboard employee={employee} />

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
        <Card className="relative overflow-hidden p-6 sm:p-8">
          <span className="absolute inset-y-0 left-0 w-1 bg-brand" aria-hidden="true" />
          <div className="max-w-2xl">
            <span className="inline-flex items-center rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-strong">
              {employee.roleLabel}
            </span>
            <h2 className="mt-5 text-2xl font-semibold tracking-[-0.035em] text-primary">A clear start to your day.</h2>
            <p className="mt-3 text-[15px] leading-7 text-secondary">{role.welcomeCopy}</p>
            <Link
              to="/notice-board"
              className="mt-7 inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-control)] bg-brand px-4 text-sm font-semibold text-on-brand shadow-[var(--shadow-button)] transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Go to Notice Board
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center gap-3">
            <Avatar name={employee.displayName} size="lg" src={employee.avatarUrl ?? profileAvatarUrl(employee.id)} />
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-primary">{employee.displayName}</h2>
              <p className="mt-0.5 truncate text-sm text-secondary">{employee.email}</p>
            </div>
          </div>
          <dl className="mt-6 space-y-4 border-t border-default pt-5">
            <div className="flex items-start gap-3">
              <CircleUserRound size={17} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
              <div><dt className="text-xs text-muted">Role</dt><dd className="mt-0.5 text-sm font-medium text-primary">{employee.roleLabel}</dd></div>
            </div>
            <div className="flex items-start gap-3">
              <Building2 size={17} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
              <div><dt className="text-xs text-muted">Team or clinic</dt><dd className="mt-0.5 text-sm font-medium text-primary">{employee.assignment}</dd></div>
            </div>
            <div className="flex items-start gap-3">
              <Headphones size={17} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
              <div><dt className="text-xs text-muted">Department</dt><dd className="mt-0.5 text-sm font-medium text-primary">{employee.department}</dd></div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck size={17} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
              <div><dt className="text-xs text-muted">Account status</dt><dd className="mt-0.5 text-sm font-medium text-success">Active</dd></div>
            </div>
          </dl>
        </Card>
      </section>

      <p className="text-xs leading-5 text-muted">Operational data and permissions are provided by Bark's secured backend services.</p>
    </div>
    </BookingAgentFilterProvider>
  );
}
