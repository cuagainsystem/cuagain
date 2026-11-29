import { useCallback, useState } from 'react';
import { History } from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { PageLoader } from '../../components/common/PageLoader';
import { Pagination } from '../../components/common/Pagination';
import { SegmentedControl, type SegmentedOption } from '../../components/forms/SegmentedControl';
import { useResource } from '../../hooks/useResource';
import { listActivity } from '../../services/adminService';
import { ADMIN_PAGE_SIZE, LOG_CATEGORIES, type LogCategory } from '../../types/admin';
import { CATEGORY_TONES, describeAction } from '../../utils/adminLabels';
import { formatTimestamp } from '../../utils/formatDate';
import styles from './Admin.module.css';

type CategoryFilter = '' | LogCategory;
const OPTIONS: SegmentedOption<CategoryFilter>[] = [{ value: '', label: 'All' }, ...LOG_CATEGORIES.map((c) => ({ value: c.value as CategoryFilter, label: c.label }))];

/** Shows small facts such as "from open to claimed". Long or nested values are left out on purpose. */
function summarise(metadata: Record<string, unknown>): string {
  return Object.entries(metadata)
    .filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value) && String(value).length <= 40)
    .slice(0, 4)
    .map(([key, value]) => `${key.replace(/_/g, ' ')}: ${String(value)}`)
    .join(' · ');
}

export function AdminLogsPage() {
  const [category, setCategory] = useState<CategoryFilter>('');
  const [page, setPage] = useState(1);
  const load = useCallback(() => listActivity(category, page), [category, page]);
  const { result, reload } = useResource(load);

  const pageCount = result && result.ok ? Math.max(1, Math.ceil(result.data.total / ADMIN_PAGE_SIZE)) : 1;

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Activity log</h1>
        <p className={styles.lead}>Who did what, newest first. Entries cannot be edited or deleted, and never hold passwords or message text.</p>
      </header>

      <SegmentedControl legend="Category" value={category} options={OPTIONS} onChange={(value) => { setCategory(value); setPage(1); }} />

      {result === null ? (
        <PageLoader label="Loading the activity log" />
      ) : !result.ok ? (
        <EmptyState tone="error" title="We could not load the log" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
          {result.message}
        </EmptyState>
      ) : result.data.items.length === 0 ? (
        <EmptyState icon={History} title="Nothing recorded">No activity in this category yet.</EmptyState>
      ) : (
        <>
          <p className={styles.muted} aria-live="polite">{result.data.total} entries</p>
          <ul className={styles.list}>
            {result.data.items.map((entry) => {
              const details = summarise(entry.metadata);
              return (
                <li key={entry.id} className={styles.item} style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
                  <div className={styles.itemMain}>
                    <span className={styles.badges}>
                      <Badge tone={CATEGORY_TONES[entry.category]}>{LOG_CATEGORIES.find((c) => c.value === entry.category)?.label}</Badge>
                      <span className={styles.itemTitle}>{describeAction(entry.action)}</span>
                    </span>
                    <span className={styles.facts}>
                      <span>{entry.actorName ?? 'The system'}</span>
                      {entry.targetType ? <span>On a {entry.targetType.replace(/_/g, ' ')}</span> : null}
                      <span>{formatTimestamp(entry.createdAt)}</span>
                    </span>
                    {details ? <span className={styles.muted}>{details}</span> : null}
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination page={page} pageCount={pageCount} onChange={setPage} />
        </>
      )}
    </div>
  );
}
