import { NavLink } from 'react-router-dom';
import { Bookmark, FileText } from 'lucide-react';
import { ROUTES } from '../../utils/routes';
import styles from './SubmissionsTabs.module.css';

const TABS = [
  { to: ROUTES.myReports, label: 'Item reports', icon: FileText },
  { to: ROUTES.saved, label: 'Saved items', icon: Bookmark },
] as const;

/** Switches between the lists that make up "My submissions". */
export function SubmissionsTabs() {
  return (
    <nav aria-label="My submissions" className={styles.tabs}>
      {TABS.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} end className={styles.tab}>
          <Icon aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
