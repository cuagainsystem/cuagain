import { Link } from 'react-router-dom';
import { Bug, ChevronRight, ClipboardCheck, Flag, Hourglass, Mail } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { PageLoader } from '../../components/common/PageLoader';
import { useResource } from '../../hooks/useResource';
import { getDashboardStats, listActivity } from '../../services/adminService';
import { formatTimestamp } from '../../utils/formatDate';
import { describeAction } from '../../utils/adminLabels';
import { ROUTES } from '../../utils/routes';
import { useCallback } from 'react';
import { success, failure, type Result } from '../../services/result';
import type { ActivityEntry, DashboardStats } from '../../types/admin';
import styles from './Admin.module.css';

type Overview = { stats: DashboardStats; recent: ActivityEntry[] };

export function AdminOverviewPage() {
  const load = useCallback(async (): Promise<Result<Overview>> => {
    const [stats, recent] = await Promise.all([getDashboardStats(), listActivity('', 1)]);
    if (!stats.ok) return failure(stats.message);
    return success({ stats: stats.data, recent: recent.ok ? recent.data.items.slice(0, 6) : [] });
  }, []);
  const { result, reload } = useResource(load);

  if (result === null) return <div className={`container ${styles.page}`}><PageLoader label="Loading the dashboard" /></div>;
  if (!result.ok) {
    return (
      <div className={`container ${styles.page}`}>
        <EmptyState tone="error" title="We could not load the dashboard" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
          {result.message}
        </EmptyState>
      </div>
    );
  }

  const { stats, recent } = result.data;
  const tiles = [
    { label: 'Registered users', value: stats.totalUsers, note: stats.suspendedUsers > 0 ? `${stats.suspendedUsers} suspended` : 'None suspended', to: ROUTES.adminUsers },
    { label: 'Reports', value: stats.totalReports, note: `${stats.lostReports} lost, ${stats.foundReports} found`, to: ROUTES.adminReports },
    { label: 'Recovered items', value: stats.recoveredItems, note: 'Handover confirmed', to: ROUTES.adminAnalytics },
    { label: 'Pending claims', value: stats.pendingClaims, note: `${stats.claimsToReview} not started`, to: ROUTES.adminClaims },
    { label: 'Found this month', value: stats.foundThisMonth, note: 'Found reports posted', to: ROUTES.adminReports },
    { label: 'Unclaimed over 5 days', value: stats.unclaimedOver5Days, note: 'By the day it was reported', to: `${ROUTES.adminReports}?preset=unclaimed`, alert: stats.unclaimedOver5Days > 0 },
  ];

  const attention = [
    { icon: ClipboardCheck, label: 'Claims waiting to be reviewed', count: stats.claimsToReview, to: ROUTES.adminClaims },
    { icon: Hourglass, label: 'Found items unclaimed for more than 5 days', count: stats.unclaimedOver5Days, to: `${ROUTES.adminReports}?preset=unclaimed` },
    { icon: Flag, label: 'Open abuse reports', count: stats.openAbuseReports, to: ROUTES.adminReportedMessages },
    { icon: Bug, label: 'Unresolved errors', count: stats.openErrors, to: ROUTES.adminErrors },
    { icon: Mail, label: 'Emails that could not be sent', count: stats.emailsFailed, to: ROUTES.adminErrors },
  ].filter((item) => item.count > 0);

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Administration</h1>
        <p className={styles.lead}>How CUAgain is doing, and what needs a person.</p>
      </header>

      <section className={styles.tiles} aria-label="Key numbers">
        {tiles.map((tile) => (
          <Link key={tile.label} to={tile.to} className={styles.tile} data-alert={tile.alert === true}>
            <span className={styles.tileLabel}>{tile.label}</span>
            <span className={styles.tileValue}>{tile.value}</span>
            <span className={styles.tileNote}>{tile.note}</span>
          </Link>
        ))}
      </section>

      <section className={styles.section} aria-labelledby="attention-heading">
        <h2 id="attention-heading" className={styles.sectionTitle}>Needs attention</h2>
        {attention.length === 0 ? (
          <p className={styles.muted}>Nothing is waiting. Everything is handled.</p>
        ) : (
          <ul className={styles.attention}>
            {attention.map(({ icon: Icon, label, count, to }) => (
              <li key={label}>
                <Link to={to} className={styles.attentionLink}>
                  <span className={styles.badges}>
                    <Icon aria-hidden="true" width={18} height={18} />
                    <span>{label}</span>
                  </span>
                  <span className={styles.badges}>
                    <strong>{count}</strong>
                    <ChevronRight aria-hidden="true" width={18} height={18} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.section} aria-labelledby="recent-heading">
        <h2 id="recent-heading" className={styles.sectionTitle}>Recent activity</h2>
        {recent.length === 0 ? (
          <p className={styles.muted}>No activity recorded yet.</p>
        ) : (
          <ul className={styles.list}>
            {recent.map((entry) => (
              <li key={entry.id} className={styles.item}>
                <div className={styles.itemMain}>
                  <span className={styles.itemTitle}>{describeAction(entry.action)}</span>
                  <span className={styles.facts}>
                    <span>{entry.actorName ?? 'The system'}</span>
                    <span>{formatTimestamp(entry.createdAt)}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Link to={ROUTES.adminLogs} className={styles.muted}>See all activity</Link>
      </section>
    </div>
  );
}
