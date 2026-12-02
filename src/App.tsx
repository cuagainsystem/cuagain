import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { PageLoader } from './components/common/PageLoader';
import { AdminRoute } from './components/auth/AdminRoute';
import { StandaloneGate } from './components/auth/StandaloneGate';
import { OnboardingGate } from './components/auth/OnboardingGate';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AppLayout } from './components/navigation/AppLayout';
import { AdminShell } from './components/shell/AdminShell';
import { PortalShell } from './components/shell/PortalShell';
import { HomePage } from './pages/landing/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ROUTES } from './utils/routes';

/*
  Pages other than the landing page load on demand, so a first-time visitor
  does not download code for screens they may never open.
*/
const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const EmailConfirmedPage = lazy(() => import('./pages/auth/EmailConfirmedPage').then((m) => ({ default: m.EmailConfirmedPage })));
const VerifyEmailPage = lazy(() => import('./pages/auth/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage })));
const ForgotPasswordPage = lazy(() =>
  import('./pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  import('./pages/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
);
const PortalPage = lazy(() => import('./pages/portal/PortalPage').then((m) => ({ default: m.PortalPage })));
const BrowsePage = lazy(() => import('./pages/reports/BrowsePage').then((m) => ({ default: m.BrowsePage })));
const ClaimFormPage = lazy(() => import('./pages/claims/ClaimFormPage').then((m) => ({ default: m.ClaimFormPage })));
const ClaimDetailPage = lazy(() => import('./pages/claims/ClaimDetailPage').then((m) => ({ default: m.ClaimDetailPage })));
const AdminClaimDetailPage = lazy(() => import('./pages/claims/ClaimDetailPage').then((m) => ({ default: m.AdminClaimDetailPage })));
const MyClaimsPage = lazy(() => import('./pages/claims/MyClaimsPage').then((m) => ({ default: m.MyClaimsPage })));
const AdminClaimsPage = lazy(() => import('./pages/admin/AdminClaimsPage').then((m) => ({ default: m.AdminClaimsPage })));
const SavedPage = lazy(() => import('./pages/saved/SavedPage').then((m) => ({ default: m.SavedPage })));
const MyReportsPage = lazy(() => import('./pages/reports/MyReportsPage').then((m) => ({ default: m.MyReportsPage })));
const NewReportPage = lazy(() => import('./pages/reports/ReportFormPage').then((m) => ({ default: m.NewReportPage })));
const EditReportPage = lazy(() => import('./pages/reports/ReportFormPage').then((m) => ({ default: m.EditReportPage })));
const ReportDetailPage = lazy(() =>
  import('./pages/reports/ReportDetailPage').then((m) => ({ default: m.ReportDetailPage })),
);
const NotificationsPage = lazy(() => import('./pages/notifications/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const ConversationPage = lazy(() => import('./pages/messages/ConversationPage').then((m) => ({ default: m.ConversationPage })));
const CommunityPage = lazy(() => import('./pages/chat/CommunityPage').then((m) => ({ default: m.CommunityPage })));
const AdminReportedMessagesPage = lazy(() =>
  import('./pages/admin/AdminReportedMessagesPage').then((m) => ({ default: m.AdminReportedMessagesPage })),
);
const ProfilePage = lazy(() => import('./pages/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const NewReportChooserPage = lazy(() => import('./pages/reports/NewReportChooserPage').then((m) => ({ default: m.NewReportChooserPage })));
const MessagesLayout = lazy(() => import('./pages/messages/MessagesLayout').then((m) => ({ default: m.MessagesLayout })));
const MessagesIndex = lazy(() => import('./pages/messages/MessagesLayout').then((m) => ({ default: m.MessagesIndex })));
const AdminOverviewPage = lazy(() => import('./pages/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage })));
const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })));
const AdminReportsPage = lazy(() => import('./pages/admin/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage })));
const AdminLogsPage = lazy(() => import('./pages/admin/AdminLogsPage').then((m) => ({ default: m.AdminLogsPage })));
const AdminErrorsPage = lazy(() => import('./pages/admin/AdminErrorsPage').then((m) => ({ default: m.AdminErrorsPage })));
const AdminFeedbackPage = lazy(() => import('./pages/admin/AdminFeedbackPage').then((m) => ({ default: m.AdminFeedbackPage })));
const AdminHandoverPage = lazy(() => import('./pages/admin/AdminHandoverPage').then((m) => ({ default: m.AdminHandoverPage })));
const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminAnalyticsPage').then((m) => ({ default: m.AdminAnalyticsPage })));
const WelcomePage = lazy(() => import('./pages/onboarding/WelcomePage').then((m) => ({ default: m.WelcomePage })));
const DesignSystemPage = lazy(() =>
  import('./pages/design-system/DesignSystemPage').then((m) => ({ default: m.DesignSystemPage })),
);

export default function App() {
  const { pathname } = useLocation();

  return (
    <ErrorBoundary resetKey={pathname}>
      <Routes>
        {/* The public website: landing page, sign in and account pages. */}
        <Route element={<AppLayout />}>
          <Route path={ROUTES.home} element={<StandaloneGate><HomePage /></StandaloneGate>} />
          <Route path={ROUTES.designSystem} element={<DesignSystemPage />} />
          <Route path={ROUTES.login} element={<LoginPage />} />
          <Route path={ROUTES.register} element={<RegisterPage />} />
          <Route path={ROUTES.verifyEmail} element={<VerifyEmailPage />} />
          <Route path={ROUTES.emailConfirmed} element={<EmailConfirmedPage />} />
          <Route path={ROUTES.forgotPassword} element={<ForgotPasswordPage />} />
          <Route path={ROUTES.resetPassword} element={<ResetPasswordPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          {/* The one-time welcome tutorial. Skippable, and full screen on its own. */}
          <Route path={ROUTES.welcome} element={
              <Suspense fallback={<PageLoader label="Loading" />}>
                <WelcomePage />
              </Suspense>
            } />

          {/* The student portal: its own sidebar and top bar. New accounts see the tutorial first. */}
          <Route element={<OnboardingGate />}>
            <Route element={<PortalShell />}>
              <Route path={ROUTES.portal} element={<PortalPage />} />
              <Route path={ROUTES.reports} element={<BrowsePage />} />
              <Route path={ROUTES.myReports} element={<MyReportsPage />} />
              <Route path={ROUTES.saved} element={<SavedPage />} />
              <Route path={ROUTES.newReport} element={<NewReportChooserPage />} />
              <Route path="/reports/new/:type" element={<NewReportPage />} />
              <Route path="/reports/:id/edit" element={<EditReportPage />} />
              <Route path="/reports/:id/claim" element={<ClaimFormPage />} />
              <Route path="/reports/:id" element={<ReportDetailPage />} />
              <Route path={ROUTES.myClaims} element={<MyClaimsPage />} />
              <Route path="/claims/:id" element={<ClaimDetailPage />} />
              <Route path={ROUTES.notifications} element={<NotificationsPage />} />
              <Route element={<MessagesLayout />}>
                <Route path={ROUTES.messages} element={<MessagesIndex />} />
                <Route path="/messages/:conversationId" element={<ConversationPage />} />
              </Route>
              <Route path={ROUTES.community} element={<CommunityPage />} />
              <Route path={ROUTES.profile} element={<ProfilePage />} />
            </Route>
            </Route>

          {/* The administrator dashboard: a separate shell with its own menu. */}
          <Route element={<AdminRoute />}>
            <Route element={<AdminShell />}>
              <Route path={ROUTES.admin} element={<AdminOverviewPage />} />
              <Route path={ROUTES.adminUsers} element={<AdminUsersPage />} />
              <Route path={ROUTES.adminReports} element={<AdminReportsPage />} />
              <Route path={ROUTES.adminClaims} element={<AdminClaimsPage />} />
              <Route path="/admin/claims/:id" element={<AdminClaimDetailPage />} />
              <Route path={ROUTES.adminReportedMessages} element={<AdminReportedMessagesPage />} />
              {/* The old address still works for bookmarks and old notifications. */}
              <Route path={ROUTES.adminAbuse} element={<Navigate to={ROUTES.adminReportedMessages} replace />} />
              <Route path={ROUTES.adminLogs} element={<AdminLogsPage />} />
              <Route path={ROUTES.adminErrors} element={<AdminErrorsPage />} />
              <Route path={ROUTES.adminAnalytics} element={<AdminAnalyticsPage />} />
              <Route path={ROUTES.adminFeedback} element={<AdminFeedbackPage />} />
              <Route path={ROUTES.adminHandover} element={<AdminHandoverPage />} />
              <Route path={`${ROUTES.adminHandover}/:code`} element={<AdminHandoverPage />} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </ErrorBoundary>
  );
}
