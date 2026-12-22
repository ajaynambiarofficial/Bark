import { Navigate, Outlet, createBrowserRouter } from "react-router";
import { Pill } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { AppShell } from "../components/layout/AppShell";
import { LoadingScreen } from "../components/ui/LoadingScreen";
import { EscalationsPage } from "../pages/EscalationsPage";
import { CreateEscalationPage } from "../features/escalations/CreateEscalationPage";
import { EscalationDetailPage } from "../features/escalations/EscalationDetailPage";
import { LoginPage } from "../pages/LoginPage";
import { WelcomePage } from "../pages/WelcomePage";
import { BookingsPage } from "../pages/BookingsPage";
import { GuidePage } from "../pages/GuidePage";
import { CalendarPage } from "../pages/CalendarPage";
import { PawcarePlaceholderPage } from "../pages/PawcarePlaceholderPage";
import { DiagnosticsPage } from "../pages/DiagnosticsPage";
import { AdminControlPage } from "../pages/AdminControlPage";
import { PawcareBookingPage } from "../pages/PawcareBookingPage";
import { PawcareAppointmentsPage } from "../pages/PawcareAppointmentsPage";
import { QuoteGeneratorPage } from "../pages/QuoteGeneratorPage";
import { PawcareSlotFinderPage } from "../pages/PawcareSlotFinderPage";
import { ClinicChatPage } from "../pages/ClinicChatPage";
import { ProfilePage } from "../pages/ProfilePage";
import { ForgotPasswordPage } from "../pages/ForgotPasswordPage";
import { FeatureRequestPage } from "../features/escalations/FeatureRequestPage";
import { NoticeBoardPage } from "../pages/NoticeBoardPage";
import { TeamEmailPage } from "../pages/TeamEmailPage";
import { LeaderboardPage } from "../pages/LeaderboardPage";
import { AgentStatsPage } from "../pages/AgentStatsPage";
import { PacmanPage } from "../pages/PacmanPage";
import { canViewAgentStats } from "../auth/agentStatsAccess";
import { ModuleRoute, ModulesDisabledPage } from "../modules/ModuleRoute";
import { AudioTranscriptionPage } from "../pages/AudioTranscriptionPage";
import { WorkspacePage } from "../pages/WorkspacePage";
import { canTranscribeAudio } from "../auth/audioTranscriptionAccess";
import { VetPmsPage } from "../pages/VetPmsPage";
import { PawcarePortalPage } from "../pages/PawcarePortalPage";

function ProtectedRoute() {
  const { employee, isRestoring } = useAuth();
  if (isRestoring) return <LoadingScreen />;
  if (!employee) return <Navigate to="/login" replace state={{ from: window.location.pathname }} />;
  return <Outlet />;
}

function RootRedirect() {
  const { employee, isRestoring } = useAuth();
  if (isRestoring) return <LoadingScreen />;
  return <Navigate to={employee ? "/welcome" : "/login"} replace />;
}

function AgentStatsRoute() {
  const { employee } = useAuth();
  if (!canViewAgentStats(employee?.role)) return <Navigate to="/welcome" replace />;
  return <ModuleRoute moduleKey="team.agent-stats"><AgentStatsPage /></ModuleRoute>;
}

function AudioTranscriptionRoute() {
  const { employee } = useAuth();
  if (!canTranscribeAudio(employee?.role)) return <Navigate to="/welcome" replace />;
  return <ModuleRoute moduleKey="team.audio-transcription"><AudioTranscriptionPage /></ModuleRoute>;
}

export const router = createBrowserRouter([
  { path: "/", element: <RootRedirect /> },
  { path: "/login", element: <LoginPage /> },
  { path: "/forgot-password", element: <ForgotPasswordPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppShell />,
        children: [
          { path: "/welcome", element: <ModuleRoute moduleKey="team.home"><WelcomePage /></ModuleRoute> },
          { path: "/leaderboard", element: <ModuleRoute moduleKey="team.leaderboard"><LeaderboardPage /></ModuleRoute> },
          { path: "/agent-stats", element: <AgentStatsRoute /> },
          { path: "/bookings", element: <ModuleRoute moduleKey="team.bookings"><BookingsPage /></ModuleRoute> },
          { path: "/calendar", element: <ModuleRoute moduleKey="team.calendar"><CalendarPage /></ModuleRoute> },
          { path: "/escalations", element: <ModuleRoute moduleKey="team.escalations"><EscalationsPage /></ModuleRoute> },
          { path: "/guide", element: <ModuleRoute moduleKey="team.guide"><GuidePage /></ModuleRoute> },
          { path: "/notice-board", element: <ModuleRoute moduleKey="team.notice-board"><NoticeBoardPage /></ModuleRoute> },
          { path: "/team-email", element: <ModuleRoute moduleKey="team.team-email"><TeamEmailPage /></ModuleRoute> },
          { path: "/audio-transcription", element: <AudioTranscriptionRoute /> },
          { path: "/workspace", element: <ModuleRoute moduleKey="team.workspace"><WorkspacePage /></ModuleRoute> },
          { path: "/pawcare/vetpms", element: <ModuleRoute moduleKey="pawcare.vetpms"><VetPmsPage /></ModuleRoute> },
          { path: "/pawcare/portal", element: <ModuleRoute moduleKey="pawcare.portal"><PawcarePortalPage /></ModuleRoute> },
          { path: "/pawcare/booking", element: <ModuleRoute moduleKey="pawcare.booking"><PawcareBookingPage /></ModuleRoute> },
          { path: "/pawcare/appointments", element: <ModuleRoute moduleKey="pawcare.appointments"><PawcareAppointmentsPage /></ModuleRoute> },
          { path: "/pawcare/quotes", element: <ModuleRoute moduleKey="pawcare.quotes"><QuoteGeneratorPage /></ModuleRoute> },
          { path: "/pawcare/slot-finder", element: <ModuleRoute moduleKey="pawcare.slot-finder"><PawcareSlotFinderPage /></ModuleRoute> },
          { path: "/pawcare/chat", element: <ModuleRoute moduleKey="pawcare.chat"><ClinicChatPage /></ModuleRoute> },
          { path: "/pawcare/pharmacy", element: <ModuleRoute moduleKey="pawcare.pharmacy"><PawcarePlaceholderPage title="Pharmacy" icon={Pill} /></ModuleRoute> },
          { path: "/pawcare/diagnostics", element: <ModuleRoute moduleKey="pawcare.diagnostics"><DiagnosticsPage /></ModuleRoute> },
          { path: "/modules-disabled", element: <ModulesDisabledPage /> },
          { path: "/admin", element: <AdminControlPage /> },
          { path: "/profile", element: <ProfilePage /> },
          { path: "/pacman", element: <PacmanPage /> },
          { path: "/escalations/new", element: <ModuleRoute moduleKey="team.escalations"><CreateEscalationPage /></ModuleRoute> },
          { path: "/escalations/feature-request", element: <ModuleRoute moduleKey="team.escalations"><FeatureRequestPage /></ModuleRoute> },
          { path: "/escalations/report-bug", element: <Navigate to="/escalations/new?mode=standard&kind=bug" replace /> },
          { path: "/escalations/:escalationId", element: <ModuleRoute moduleKey="team.escalations"><EscalationDetailPage /></ModuleRoute> },
        ],
      },
    ],
  },
  { path: "*", element: <RootRedirect /> },
]);
