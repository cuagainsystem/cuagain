import { useLocation } from 'react-router-dom';
import {
  BarChart3,
  Bug,
  ClipboardCheck,
  FileText,
  Flag,
  GraduationCap,
  Globe,
  History,
  LayoutDashboard,
  MessageSquareText,
  QrCode,
  Users,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { ROUTES } from '../../utils/routes';
import { AppShell } from './AppShell';
import { ShellAccount, ShellFooter } from './ShellParts';
import type { ShellGroup } from './shellTypes';

const GROUPS: ShellGroup[] = [
  {
    label: 'Manage',
    items: [
      { to: ROUTES.admin, label: 'Overview', icon: LayoutDashboard, isActive: (p) => p === ROUTES.admin },
      { to: ROUTES.adminUsers, label: 'Users', icon: Users },
      { to: ROUTES.adminReports, label: 'Reports', icon: FileText },
      { to: ROUTES.adminClaims, label: 'Claims', icon: ClipboardCheck },
      { to: ROUTES.adminHandover, label: 'Handover', icon: QrCode },
    ],
  },
  {
    label: 'Review',
    items: [
      { to: ROUTES.adminFeedback, label: 'Feedback', icon: MessageSquareText },
      { to: ROUTES.adminReportedMessages, label: 'Reported messages', icon: Flag },
    ],
  },
  {
    label: 'Monitor',
    items: [
      { to: ROUTES.adminLogs, label: 'Activity', icon: History },
      { to: ROUTES.adminErrors, label: 'Errors', icon: Bug },
      { to: ROUTES.adminAnalytics, label: 'Analytics', icon: BarChart3 },
    ],
  },
];

const TITLES: Array<[RegExp, string]> = [
  [/^\/admin$/, 'Overview'],
  [/^\/admin\/users/, 'Users'],
  [/^\/admin\/reports/, 'Reports'],
  [/^\/admin\/claims\/[^/]+$/, 'Claim review'],
  [/^\/admin\/claims/, 'Claims'],
  [/^\/admin\/handover/, 'Handover'],
  [/^\/admin\/feedback/, 'Feedback'],
  [/^\/admin\/(abuse|reported-messages)/, 'Reported messages'],
  [/^\/admin\/logs/, 'Activity'],
  [/^\/admin\/errors/, 'Errors'],
  [/^\/admin\/analytics/, 'Analytics'],
];

/** The administrator area. It has its own sidebar and shares nothing visible with the student portal. */
export function AdminShell() {
  const { profile } = useAuth();
  const { pathname } = useLocation();
  const title = TITLES.find(([pattern]) => pattern.test(pathname))?.[1] ?? 'Administration';

  return (
    <AppShell
      label="Administration"
      homeTo={ROUTES.admin}
      tagline="Administration"
      rootLabel="CUAgain Admin"
      pageTitle={title}
      account={<ShellAccount name={profile?.username ?? 'Administrator'} caption={profile?.role === 'super_admin' ? 'Super administrator' : 'Administrator'} />}
      groups={GROUPS}
      sidebarFooter={
        <ShellFooter
          links={[
            { to: ROUTES.portal, label: 'Student portal', icon: GraduationCap },
            { to: ROUTES.home, label: 'Back to website', icon: Globe },
          ]}
        />
      }
    />
  );
}
