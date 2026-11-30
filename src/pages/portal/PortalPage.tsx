import { useCallback, useState } from 'react';
import { ArrowRight, Bell, ClipboardCheck, FileText, MapPinCheck, PackageSearch } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { FormNotice } from '../../components/common/FormNotice';
import { NotificationDialog } from '../../components/notifications/NotificationDialog';
import { useReportDialogs } from '../../components/reports/reportDialogsContext';
import { ReportChoiceCards } from '../../components/reports/ReportChoiceCards';
import { ReportGrid, ReportGridSkeleton } from '../../components/reports/ReportGrid';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { loadDashboard, type DashboardData, type NotificationItem } from '../../services/dashboardService';
import { success, type Result } from '../../services/result';
import { CLAIM_STATUS_LABELS, CLAIM_STATUS_TONES } from '../../utils/claimLabels';
import { formatTimestamp } from '../../utils/formatDate';
import { claimRoutes, ROUTES } from '../../utils/routes';
import styles from './PortalPage.module.css';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function interleave<T>(first: T[], second: T[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(first.length, second.length); i += 1) {
    if (i < first.length) out.push(first[i]);
    if (i < second.length) out.push(second[i]);
  }
  return out;
}

function SectionError({ message }: { message: string }) {
  return <FormNotice tone="error">{message}</FormNotice>;
}

/*
  The signed-in home. Every block loads on its own, so a problem in one (say, notifications)
  never hides the rest. The role shown here comes from the database, not from sign-up data.
*/
export function PortalPage() {
  const { user, profile, profileStatus, refreshProfile } = useAuth();
  const userId = user?.id ?? '';

  // The version goes up when a report is created or deleted in a dialog, so the overview loads again.
  const version = useReportDialogs()?.version ?? 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(async (): Promise<Result<DashboardData>> => success(await loadDashboard(userId)), [userId, version]);
  const [shownNotification, setShownNotification] = useState<NotificationItem | null>(null);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const { result, reload } = useResource(load);
  const data = result?.ok ? result.data : null;

  // Both lists are already newest first, so taking turns shows the latest of each kind.
  const recent = data ? interleave(data.recentFound.ok ? data.recentFound.data : [], data.recentLost.ok ? data.recentLost.data : []).slice(0, 6) : [];
  const username = profile?.username ?? 'there';
  const unread = data?.notifications.ok ? data.notifications.data.filter((item) => !item.isRead).length : 0;
  const activeClaims = data?.claims.ok
    ? data.claims.data.filter((claim) => ['pending', 'under_review', 'more_info_required', 'approved'].includes(claim.status)).length
    : 0;

  return (
    <div className={`container ${styles.page}`}>
      <div className={styles.top}>
        <header className={styles.hero}>
          <span className={styles.eyebrow}>A smarter way to reunite</span>
          <h1 className={styles.title}>
            {greeting()}, <em>{username}</em>.
          </h1>
          <p className={styles.lead}>Misplaced something on campus? Or found an item that needs its way home? Start here and let the community help.</p>
          <Link to={ROUTES.reports} className={styles.heroButton}>
            Explore item board
            <ArrowRight aria-hidden="true" />
          </Link>
        </header>

        <div className={styles.emblem} aria-hidden="true">
          <span className={styles.emblemRing}>
            <MapPinCheck />
          </span>
          <span className={styles.emblemText}>Lost · Found · Reunited</span>
        </div>
      </div>

      {profileStatus === 'error' ? (
        <div className={styles.stack}>
          <FormNotice tone="error">We could not load your account details.</FormNotice>
          <Button variant="secondary" onClick={refreshProfile}>
            Try again
          </Button>
        </div>
      ) : null}

      {profileStatus === 'missing' ? (
        <FormNotice tone="error">
          Your account has no profile yet. Please sign out and contact the lost and found office.
        </FormNotice>
      ) : null}

      {profile?.status === 'suspended' ? (
        <FormNotice tone="warning" title="Your account is suspended">
          You can look around, but you cannot report, claim or message until the lost and found office restores your account.
        </FormNotice>
      ) : null}

      <section className={styles.stats} aria-label="Your activity">
        <Link to={ROUTES.myReports} className={styles.stat}>
          <FileText aria-hidden="true" />
          <span className={styles.statValue}>{data?.summary.ok ? data.summary.data.total : '-'}</span>
          <span className={styles.statLabel}>Your reports</span>
          <span className={styles.statNote}>{data?.summary.ok ? `${data.summary.data.open} still open` : 'Loading'}</span>
        </Link>
        <Link to={ROUTES.myClaims} className={styles.stat}>
          <ClipboardCheck aria-hidden="true" />
          <span className={styles.statValue}>{data?.claims.ok ? activeClaims : '-'}</span>
          <span className={styles.statLabel}>Active claims</span>
          <span className={styles.statNote}>See all your claims</span>
        </Link>
        <div className={styles.stat}>
          <Bell aria-hidden="true" />
          <span className={styles.statValue}>{data?.notifications.ok ? unread : '-'}</span>
          <span className={styles.statLabel}>Unread notifications</span>
          <span className={styles.statNote}>{unread === 0 ? 'You are all caught up' : 'See below'}</span>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="make-report">
        <div className={styles.sectionHeader}>
          <div>
            <h2 id="make-report" className={styles.sectionTitle}>
              Make a report
            </h2>
            <p className={styles.muted}>Choose what happened and share the details.</p>
          </div>
        </div>
        <ReportChoiceCards />
      </section>

      <section className={styles.section} aria-labelledby="recent-reports">
        <div className={styles.sectionHeader}>
          <div>
            <h2 id="recent-reports" className={styles.sectionTitle}>
              Recently reported
            </h2>
            <p className={styles.muted}>Latest updates from around campus.</p>
          </div>
          <Link to={ROUTES.reports} className={styles.sectionLink}>
            See all items
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        {data === null ? (
          <ReportGridSkeleton count={4} />
        ) : !data.recentFound.ok && !data.recentLost.ok ? (
          <SectionError message={data.recentFound.message} />
        ) : recent.length === 0 ? (
          <EmptyState icon={PackageSearch} title="Nothing reported yet">
            New lost and found reports appear here as soon as someone files them.
          </EmptyState>
        ) : (
          <ReportGrid reports={recent} currentUserId={userId} />
        )}
      </section>

      <div className={styles.columns}>
        <section className={styles.panel} aria-labelledby="claims-heading">
          <h2 id="claims-heading" className={styles.sectionTitle}>
            Your claims
          </h2>
          {data === null ? (
            <p className={styles.muted}>Loading</p>
          ) : !data.claims.ok ? (
            <SectionError message={data.claims.message} />
          ) : data.claims.data.length === 0 ? (
            <p className={styles.muted}>You have not claimed anything. If you see your item in the found list, open it and send a claim.</p>
          ) : (
            <ul className={styles.list}>
              {data.claims.data.map((claim) => (
                <li key={claim.id}>
                  <Link to={claimRoutes.detail(claim.id)} className={styles.listItem}>
                    <div>
                      <p className={styles.itemTitle}>{claim.reportTitle}</p>
                      <p className={styles.itemMeta}>{formatTimestamp(claim.createdAt)}</p>
                    </div>
                    <Badge tone={CLAIM_STATUS_TONES[claim.status]}>{CLAIM_STATUS_LABELS[claim.status]}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="notifications-heading">
          <h2 id="notifications-heading" className={styles.sectionTitle}>
            Notifications
          </h2>
          {data === null ? (
            <p className={styles.muted}>Loading</p>
          ) : !data.notifications.ok ? (
            <SectionError message={data.notifications.message} />
          ) : data.notifications.data.length === 0 ? (
            <p className={styles.muted}>Nothing new. Updates about your reports and claims will show up here.</p>
          ) : (
            <ul className={styles.list}>
              {data.notifications.data.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={styles.listItem}
                    data-unread={!item.isRead}
                    onClick={() => {
                      setShownNotification(item);
                      setNotificationOpen(true);
                    }}
                  >
                    <div>
                      <p className={styles.itemTitle}>{item.title}</p>
                      {item.body ? <p className={styles.itemMeta}>{item.body}</p> : null}
                      <p className={styles.itemMeta}>{formatTimestamp(item.createdAt)}</p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <NotificationDialog item={shownNotification} open={notificationOpen} onClose={() => { setNotificationOpen(false); reload(); }} />

      {result !== null && !result.ok ? (
        <div className={styles.stack}>
          <FormNotice tone="error">{result.message}</FormNotice>
          <Button variant="secondary" onClick={reload}>
            Try again
          </Button>
        </div>
      ) : null}
    </div>
  );
}
