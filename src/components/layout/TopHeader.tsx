import { Menu } from "lucide-react";
import { useLocation } from "react-router";
import { UserProfileMenu } from "./UserProfileMenu";
import { NoticeNotifications } from "./NoticeNotifications";
import { GlobalSearch } from "./GlobalSearch";

interface TopHeaderProps {
  onOpenMobile(): void;
}

const pageMeta: Record<string, { title: string; subtitle: string }> = {
  "/welcome": { title: "Home", subtitle: "Your Bark workspace" },
  "/leaderboard": { title: "Leaderboard", subtitle: "Month-to-date agent performance" },
  "/agent-stats": { title: "Agent Stats", subtitle: "Team-wide sales performance" },
  "/bookings": { title: "Bookings", subtitle: "Bookings workspace" },
  "/calendar": { title: "Calendar", subtitle: "Team schedule" },
  "/guide": { title: "Guide", subtitle: "Escalations guide" },
  "/team-email": { title: "Team Email", subtitle: "Draft and send team updates" },
  "/audio-transcription": { title: "Audio transcription", subtitle: "Upload audio and create a transcript" },
  "/pawcare/booking": { title: "Booking", subtitle: "Pawcare" },
  "/pawcare/appointments": { title: "Appointments", subtitle: "Pawcare" },
  "/pawcare/quotes": { title: "Quote generator", subtitle: "Pawcare" },
  "/pawcare/slot-finder": { title: "Slot Finder", subtitle: "Pawcare" },
  "/pawcare/chat": { title: "Clinic Chat", subtitle: "Pawcare" },
  "/pawcare/pharmacy": { title: "Pharmacy", subtitle: "Pawcare" },
  "/pawcare/diagnostics": { title: "Diagnostics", subtitle: "Pawcare" },
  "/escalations": { title: "Escalations", subtitle: "Operational coordination" },
};

export function TopHeader({ onOpenMobile }: TopHeaderProps) {
  const location = useLocation();
  const current = location.pathname.startsWith("/escalations")
    ? pageMeta["/escalations"]!
    : pageMeta[location.pathname] ?? { title: "Bark", subtitle: "Supertails operations" };

  return (
    <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between border-b border-default bg-header px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      <div className="flex min-w-0 shrink-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobile}
          className="grid size-10 place-items-center rounded-[var(--radius-control)] text-secondary hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:hidden"
          aria-label="Open navigation"
        >
          <Menu size={20} />
        </button>
        <div>
          <p className="text-sm font-semibold text-primary">{current.title}</p>
          <p className="hidden text-xs text-muted sm:block">{current.subtitle}</p>
        </div>
      </div>
      <GlobalSearch />
      <div className="flex shrink-0 items-center gap-1.5">
        <NoticeNotifications />
        <UserProfileMenu />
      </div>
    </header>
  );
}
