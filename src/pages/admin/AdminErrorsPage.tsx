import { useCallback, useState } from 'react';
import { Bug, CheckCircle2, EyeOff, RotateCcw, Search } from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { FormNotice } from '../../components/common/FormNotice';
import { PageLoader } from '../../components/common/PageLoader';
import { Pagination } from '../../components/common/Pagination';
import { SegmentedControl, type SegmentedOption } from '../../components/forms/SegmentedControl';
import { SelectField } from '../../components/forms/SelectField';
import { useResource } from '../../hooks/useResource';
import { listErrors, setErrorResolution } from '../../services/adminService';
import { ADMIN_PAGE_SIZE, type ErrorEntry, type ErrorFilters, type ErrorResolution } from '../../types/admin';
import { RESOLUTION_LABELS, RESOLUTION_TONES, SEVERITY_LABELS, SEVERITY_TONES } from '../../utils/adminLabels';
import { formatTimestamp } from '../../utils/formatDate';
import styles from './Admin.module.css';

const RESOLUTION_OPTIONS: SegmentedOption<ErrorFilters['resolution']>[] = [
  { value: 'active', label: 'Needs attention' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'ignored', label: 'Ignored' },
  { value: '', label: 'All' },
];

export function AdminErrorsPage() {
  const [filters, setFilters] = useState<ErrorFilters>({ resolution: 'active', severity: '' });
  const [page, setPage] = useState(1);
  const load = useCallback(() => listErrors(filters, page), [filters, page]);
  const { result, reload } = useResource(load);
  const [error, setError] = useState<string | null>(null);
  const [workingId, setWorkingId] = useState<string | null>(null);

  async function change(entry: ErrorEntry, resolution: ErrorResolution) {
    setWorkingId(entry.id);
    setError(null);
    const outcome = await setErrorResolution(entry.id, resolution);
    setWorkingId(null);
    if (!outcome.ok) setError(outcome.message);
    reload();
  }

  const pageCount = result && result.ok ? Math.max(1, Math.ceil(result.data.total / ADMIN_PAGE_SIZE)) : 1;

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Errors</h1>
        <p className={styles.lead}>
          Unexpected faults from the app and the server. Everyday problems such as a wrong password are not listed. Repeats of the same fault are counted on one record.
        </p>
      </header>

      <SegmentedControl legend="Show" value={filters.resolution} options={RESOLUTION_OPTIONS} onChange={(value) => { setFilters({ ...filters, resolution: value }); setPage(1); }} />
      <div className={styles.filters}>
        <SelectField
          label="Severity"
          placeholder="Any severity"
          value={filters.severity}
          options={(Object.keys(SEVERITY_LABELS) as (keyof typeof SEVERITY_LABELS)[]).map((value) => ({ value, label: SEVERITY_LABELS[value] }))}
          onChange={(e) => { setFilters({ ...filters, severity: e.target.value as ErrorFilters['severity'] }); setPage(1); }}
        />
      </div>

      {error ? <FormNotice tone="error">{error}</FormNotice> : null}

      {result === null ? (
        <PageLoader label="Loading errors" />
      ) : !result.ok ? (
        <EmptyState tone="error" title="We could not load the error log" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
          {result.message}
        </EmptyState>
      ) : result.data.items.length === 0 ? (
        <EmptyState icon={Bug} title="No errors here">Nothing matches this view. That is good news.</EmptyState>
      ) : (
        <>
          <p className={styles.muted} aria-live="polite">{result.data.total} records</p>
          <ul className={styles.list}>
            {result.data.items.map((entry) => {
              const done = entry.resolution === 'resolved' || entry.resolution === 'ignored';
              return (
                <li key={entry.id} className={styles.item}>
                  <div className={styles.itemMain}>
                    <span className={styles.badges}>
                      <Badge tone={SEVERITY_TONES[entry.severity]}>{SEVERITY_LABELS[entry.severity]}</Badge>
                      <Badge tone="neutral">{entry.source}</Badge>
                      <Badge tone={RESOLUTION_TONES[entry.resolution]}>{RESOLUTION_LABELS[entry.resolution]}</Badge>
                      {entry.count > 1 ? <Badge tone="info">{entry.count} times</Badge> : null}
                    </span>
                    <p className={styles.message}>{entry.message}</p>
                    <span className={styles.facts}>
                      <span>{formatTimestamp(entry.createdAt)}</span>
                      {entry.path ? <span>Page {entry.path}</span> : null}
                      {entry.code ? <span>Code {entry.code}</span> : null}
                      {entry.resolvedAt ? <span>Closed {formatTimestamp(entry.resolvedAt)}</span> : null}
                    </span>
                  </div>
                  <div className={styles.itemActions}>
                    {done ? (
                      <Button variant="secondary" size="sm" leadingIcon={RotateCcw} onClick={() => void change(entry, 'open')} loading={workingId === entry.id}>Reopen</Button>
                    ) : (
                      <>
                        {entry.resolution === 'open' ? (
                          <Button variant="secondary" size="sm" leadingIcon={Search} onClick={() => void change(entry, 'investigating')} loading={workingId === entry.id}>Investigating</Button>
                        ) : null}
                        <Button size="sm" leadingIcon={CheckCircle2} onClick={() => void change(entry, 'resolved')} loading={workingId === entry.id}>Resolved</Button>
                        <Button variant="ghost" size="sm" leadingIcon={EyeOff} onClick={() => void change(entry, 'ignored')} disabled={workingId === entry.id}>Ignore</Button>
                      </>
                    )}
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
