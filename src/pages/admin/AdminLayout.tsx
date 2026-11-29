import { NavLink, Outlet } from 'react-router-dom';
import { BarChart3, Bug, FileText, Flag, History, LayoutDashboard, Users, ClipboardCheck, QrCode, MessageSquareText } from 'lucide-react';
import { ROUTES } from '../../utils/routes';
import styles from './Admin.module.css';

const ITEMS = [
  { to: ROUTES.admin, label: 'Overview', icon: LayoutDashboard, end: true },
  { to: ROUTES.adminUsers, label: 'Users', icon: Users },
  { to: ROUTES.adminReports, label: 'Reports', icon: FileText },
  { to: ROUTES.adminClaims, label: 'Claims', icon: ClipboardCheck },
  { to: ROUTES.adminHandover, label: 'Handover', icon: QrCode },
  { to: ROUTES.adminFeedback, label: 'Feedback', icon: MessageSquareText },
  { to: ROUTES.adminAbuse, label: 'Abuse', icon: Flag },
  { to: ROUTES.adminLogs, label: 'Activity', icon: History },
  { to: ROUTES.adminErrors, label: 'Errors', icon: Bug },
  { to: ROUTES.adminAnalytics, label: 'Analytics', icon: BarChart3 },
] as const;

/** Shared frame for every administrator screen: one menu, the page below it. */
export function AdminLayout() {
  return (
    <>
      <div className={`container ${styles.layout}`}>
      <nav aria-label="Administration" className={styles.navWrap}>
        <ul className={styles.nav}>
          {ITEMS.map(({ to, label, icon: Icon, ...rest }) => (
            <li key={to}>
              <NavLink to={to} end={'end' in rest} className={styles.navLink}>
                <Icon aria-hidden="true" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      </div>
      <Outlet />
    </>
  );
}
