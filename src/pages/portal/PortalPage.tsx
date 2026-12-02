import { useCallback } from 'react';
import { ArrowRight, Bookmark, ClipboardCheck, FileText, MapPinCheck, PackageSearch } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { FormNotice } from '../../components/common/FormNotice';
import { useReportDialogs } from '../../components/reports/reportDialogsContext';
import { ReportChoiceCards } from '../../components/reports/ReportChoiceCards';
import { ReportGrid, ReportGridSkeleton } from '../../components/reports/ReportGrid';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { loadDashboard, type DashboardData } from '../../services/dashboardService';
import { success, type Result } from '../../services/result';
import { ROUTES } from '../../utils/routes';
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
  The signed-in home. Every block loads on its own, so a problem in one (say, the claims count)
  never hides the rest. The role shown here comes from the database, not from sign-up data.
*/
export function PortalPage() {
  const { user, profile, profileStatus, refreshProfile } = useAuth();
  const userId = user?.id ?? '';

  // The version goes up when a report is created or deleted in a dialog, so the overview loads again.
  const version = useReportDialogs()?.version ?? 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(async (): Promise<Result<DashboardData>> => success(await loadDashboard(userId)), [userId, version]);
  const { result, reload } = useResource(load);
  const data = result?.ok ? result.data : null;

  // Both lists are already newest first, so taking turns shows the latest of each kind.
  const recent = data ? interleave(data.recentFound.ok ? data.recentFound.data : [], data.recentLost.ok ? data.recentLost.data : []).slice(0, 6) : [];
  const username = profile?.username ?? 'there';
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
        <Link to={ROUTES.saved} className={styles.stat}>
          <Bookmark aria-hidden="true" />
          <span className={styles.statValue}>
            <ArrowRight aria-hidden="true" />
          </span>
          <span className={styles.statLabel}>Saved items</span>
          <span className={styles.statNote}>Items you are keeping an eye on</span>
        </Link>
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
