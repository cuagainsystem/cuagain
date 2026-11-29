import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquareText } from 'lucide-react';
import { Stars } from '../../components/claims/FeedbackCard';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { PageLoader } from '../../components/common/PageLoader';
import { Pagination } from '../../components/common/Pagination';
import { SegmentedControl, type SegmentedOption } from '../../components/forms/SegmentedControl';
import { useResource } from '../../hooks/useResource';
import { getFeedbackSummary, listFeedback } from '../../services/feedbackService';
import { ADMIN_PAGE_SIZE } from '../../types/admin';
import { FEEDBACK_ISSUES } from '../../types/feedback';
import { formatTimestamp } from '../../utils/formatDate';
import { claimRoutes } from '../../utils/routes';
import styles from './Admin.module.css';

type Filter = 'all' | 'low';
const OPTIONS: SegmentedOption<Filter>[] = [
  { value: 'all', label: 'All feedback' },
  { value: 'low', label: 'Low ratings (1 to 2)' },
];

function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className={styles.bars}>
      {rows.map((row) => (
        <li key={row.label} className={styles.barRow}>
          <span className={styles.barLabel}>{row.label}</span>
          <span className={styles.barTrack} aria-hidden="true">
            <span className={styles.barFill} style={{ display: 'block', width: `${(row.value / max) * 100}%` }} />
          </span>
          <span className={styles.barValue}>{row.value}</span>
        </li>
      ))}
    </ul>
  );
}

export function AdminFeedbackPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const loadSummary = useCallback(() => getFeedbackSummary(), []);
  const loadList = useCallback(() => listFeedback(filter === 'low', page), [filter, page]);
  const { result: summary } = useResource(loadSummary);
  const { result, reload } = useResource(loadList);

  const pageCount = result && result.ok ? Math.max(1, Math.ceil(result.data.total / ADMIN_PAGE_SIZE)) : 1;

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Feedback</h1>
        <p className={styles.lead}>What people said after getting an item back. Only administrators can read this.</p>
      </header>

      {summary && summary.ok ? (
        <>
          <div className={styles.tiles}>
            <div className={styles.tile}>
              <span className={styles.tileLabel}>Responses</span>
              <span className={styles.tileValue}>{summary.data.total}</span>
            </div>
            <div className={styles.tile}>
              <span className={styles.tileLabel}>Average rating</span>
              <span className={styles.tileValue}>{summary.data.average === null ? 'None yet' : `${summary.data.average.toFixed(1)} / 5`}</span>
            </div>
          </div>
          {summary.data.total > 0 ? (
            <div className={styles.chartGrid}>
              <section className={styles.chartCard} aria-label="Ratings">
                <h2 className={styles.sectionTitle}>Ratings</h2>
                <Bars rows={[5, 4, 3, 2, 1].map((n) => ({ label: `${n} ${n === 1 ? 'star' : 'stars'}`, value: summary.data.byRating[String(n)] ?? 0 }))} />
              </section>
              <section className={styles.chartCard} aria-label="Recurring issues">
                <h2 className={styles.sectionTitle}>Recurring issues</h2>
                <Bars rows={FEEDBACK_ISSUES.map((item) => ({ label: item.label, value: summary.data.byIssue[item.value] ?? 0 })).sort((a, b) => b.value - a.value)} />
              </section>
            </div>
          ) : null}
        </>
      ) : null}
      {summary && !summary.ok ? <EmptyState tone="error" title="We could not load the summary">{summary.message}</EmptyState> : null}

      <SegmentedControl legend="Show" value={filter} options={OPTIONS} onChange={(value) => { setFilter(value); setPage(1); }} />

      {result === null ? (
        <PageLoader label="Loading feedback" />
      ) : !result.ok ? (
        <EmptyState tone="error" title="We could not load the feedback" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
          {result.message}
        </EmptyState>
      ) : result.data.items.length === 0 ? (
        <EmptyState icon={MessageSquareText} title="No feedback yet">Owners are asked for feedback once a handover is complete.</EmptyState>
      ) : (
        <>
          <p className={styles.muted} aria-live="polite">{result.data.total} responses</p>
          <ul className={styles.list}>
            {result.data.items.map((entry) => (
              <li key={entry.id} className={styles.item} style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
                <div className={styles.itemMain}>
                  <span className={styles.badges}>
                    <Stars value={entry.rating} />
                    {entry.issue ? <Badge tone="warning">{FEEDBACK_ISSUES.find((item) => item.value === entry.issue)?.label}</Badge> : null}
                  </span>
                  {entry.comment ? <span style={{ overflowWrap: 'anywhere' }}>{entry.comment}</span> : null}
                  <span className={styles.facts}>
                    <span>{entry.userName ?? 'A user'}</span>
                    <span>{formatTimestamp(entry.createdAt)}</span>
                    <Link to={claimRoutes.adminDetail(entry.claimId)}>Open the claim</Link>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageCount={pageCount} onChange={setPage} />
        </>
      )}
    </div>
  );
}
