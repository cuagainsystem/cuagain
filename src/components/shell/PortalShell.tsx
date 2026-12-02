import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ClipboardCheck,
  ClipboardList,
  Globe,
  LayoutDashboard,
  MessageCircle,
  MessagesSquare,
  PackageSearch,
  PlusCircle,
  Search,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useUnreadCounts } from '../../hooks/useUnreadCounts';
import { NotificationsPopover } from '../notifications/NotificationsPopover';
import { ReportDialogsProvider } from '../reports/ReportDialogs';
import { useReportDialogs } from '../reports/reportDialogsContext';
import { isAdminRole } from '../../types/database';
import { ROUTES } from '../../utils/routes';
import { CountBadge } from '../communication/CountBadge';
import { AppShell } from './AppShell';
import { ShellAccount, ShellFooter, type FooterLink } from './ShellParts';
import type { ShellGroup } from './shellTypes';
import styles from './PortalShell.module.css';

const TYPE_LABELS = { student: 'Student', staff: 'Staff', teacher: 'Teacher' } as const;

/** Page names for the breadcrumb. The first match wins, so the specific ones come first. */
const TITLES: Array<[RegExp, string]> = [
  [/^\/portal$/, 'Overview'],
  [/^\/reports\/new/, 'Submit a report'],
  [/^\/reports\/[^/]+\/edit$/, 'Edit report'],
  [/^\/reports\/[^/]+\/claim$/, 'Claim an item'],
  [/^\/reports\/[^/]+$/, 'Item details'],
  [/^\/reports$/, 'Browse items'],
  [/^\/my-reports/, 'My submissions'],
  [/^\/claims\/[^/]+$/, 'Claim details'],
  [/^\/claims/, 'Your claims'],
  [/^\/saved/, 'My submissions'],
  [/^\/community/, 'Community Chat'],
  [/^\/messages/, 'Messages'],
  [/^\/notifications/, 'Notifications'],
  [/^\/profile/, 'My profile'],
];

function titleFor(pathname: string): string {
  return TITLES.find(([pattern]) => pattern.test(pathname))?.[1] ?? 'Student portal';
}

/** The student, staff and teacher area: everything a signed-in person uses day to day. */
function PortalShellFrame() {
  const { user, profile } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const counts = useUnreadCounts(user?.id);
  const dialogs = useReportDialogs();
  const [query, setQuery] = useState('');

  const username = profile?.username ?? 'Your account';
  const caption = profile
    ? isAdminRole(profile.role)
      ? profile.role === 'super_admin'
        ? 'Super administrator'
        : 'Administrator'
      : `${TYPE_LABELS[profile.user_type]} account`
    : 'Signed in';

  const groups: ShellGroup[] = [
    {
      label: 'Workspace',
      items: [
        { to: ROUTES.portal, label: 'Overview', icon: LayoutDashboard, isActive: (p) => p === ROUTES.portal },
        {
          to: ROUTES.reports,
          label: 'Browse items',
          icon: PackageSearch,
          isActive: (p) => p === ROUTES.reports || (p.startsWith('/reports/') && !p.startsWith('/reports/new')),
        },
        {
          to: ROUTES.myReports,
          label: 'My submissions',
          icon: ClipboardList,
          isActive: (p) => ['/my-reports', '/saved'].some((base) => p === base || p.startsWith(`${base}/`)),
        },
        {
          to: ROUTES.myClaims,
          label: 'Your claims',
          icon: ClipboardCheck,
          isActive: (p) => p === ROUTES.myClaims || (p.startsWith('/claims/') && p !== ROUTES.myClaims),
        },
        {
          to: ROUTES.community,
          label: 'Community Chat',
          icon: MessagesSquare,
          badge: counts.community ? <span className={styles.newDot} role="img" aria-label="new messages" /> : null,
        },
        {
          to: ROUTES.messages,
          label: 'Messages',
          icon: MessageCircle,
          nested: true,
          badge: <CountBadge count={counts.messages} label="unread messages" />,
        },
      ],
    },
    {
      label: 'Personal',
      items: [
        {
          to: '/reports/new',
          label: 'Submit a report',
          icon: PlusCircle,
          isActive: (p) => p.startsWith('/reports/new'),
          onSelect: dialogs ? () => dialogs.openNewReport() : undefined,
        },
        { to: ROUTES.profile, label: 'My profile', icon: UserRound },
      ],
    },
  ];

  function onSearch(event: FormEvent) {
    event.preventDefault();
    const text = query.trim().slice(0, 100);
    navigate(text ? `${ROUTES.reports}?q=${encodeURIComponent(text)}` : ROUTES.reports);
  }

  const footerLinks: FooterLink[] = [
    ...(isAdminRole(profile?.role) ? [{ to: ROUTES.admin, label: 'Admin dashboard', icon: ShieldCheck }] : []),
    { to: ROUTES.home, label: 'Back to website', icon: Globe },
  ];

  return (
    <AppShell
      label="Student portal"
      homeTo={ROUTES.portal}
      tagline="Campus lost and found"
      rootLabel="CUAgain"
      pageTitle={titleFor(pathname)}
      account={<ShellAccount name={username} caption={caption} />}
      groups={groups}
      sidebarFooter={<ShellFooter links={footerLinks} />}
      topbarEnd={
        <>
          <form role="search" className={styles.search} onSubmit={onSearch}>
            <Search aria-hidden="true" />
            <label className="visually-hidden" htmlFor="portal-search">
              Search campus items
            </label>
            <input
              id="portal-search"
              type="search"
              value={query}
              maxLength={100}
              placeholder="Search campus items..."
              onChange={(event) => setQuery(event.target.value)}
            />
          </form>
          <NotificationsPopover unread={counts.notifications} />
        </>
      }
    />
  );
}

/** The student portal frame. The report dialogs live here so every page inside it can open them. */
export function PortalShell() {
  return (
    <ReportDialogsProvider>
      <PortalShellFrame />
    </ReportDialogsProvider>
  );
}
