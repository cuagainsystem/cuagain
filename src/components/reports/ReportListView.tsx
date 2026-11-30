import { useCallback, useState } from 'react';
import { PackageSearch, Plus } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { useSearchFilters } from '../../hooks/useSearchFilters';
import { matchingEnabled } from '../../services/matchService';
import { searchReports } from '../../services/reportService';
import { ROUTES } from '../../utils/routes';
import { Button } from '../common/Button';
import { ButtonLink } from '../common/ButtonLink';
import { EmptyState } from '../common/EmptyState';
import { Pagination } from '../common/Pagination';
import { PageHeading } from '../shell/PageHeading';
import { SubmissionsTabs } from '../shell/SubmissionsTabs';
import { FilterBar } from './FilterBar';
import { SearchByPhotoDialog } from './SearchByPhotoDialog';
import { ReportGrid, ReportGridSkeleton } from './ReportGrid';
import { useReportDialogs } from './reportDialogsContext';
import styles from './ReportListView.module.css';

type ReportListViewProps = {
  title: string;
  lead: string;
  /** Only the signed-in user's own reports. */
  mine?: boolean;
  /** Text for the "nothing here yet" state. */
  emptyTitle: string;
  emptyText: string;
};

/** The shared screen behind both "Browse" and "My reports": filters, results and every loading, empty and error state. */
export function ReportListView({ title, lead, mine = false, emptyTitle, emptyText }: ReportListViewProps) {
  const { user } = useAuth();
  const { filters, update, clear } = useSearchFilters();
  const [photoSearchOpen, setPhotoSearchOpen] = useState(false);
  const dialogs = useReportDialogs();
  // Goes up when a report is created or deleted in a dialog, so the list loads again by itself.
  const version = dialogs?.version ?? 0;

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => searchReports(filters, { mine }), [filters, mine, version]);
  const { result, reload } = useResource(load);

  const hasAnyFilter = Boolean(
    filters.query || filters.type || filters.categorySlug || filters.location || filters.from || filters.to || filters.status,
  );

  function changePage(page: number) {
    update({ page });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className={`container ${styles.page}`}>
      <PageHeading
        title={title}
        lead={lead}
        actions={
          dialogs ? (
            <Button leadingIcon={Plus} onClick={() => dialogs.openNewReport()}>
              New report
            </Button>
          ) : (
            <ButtonLink to={ROUTES.newReport} leadingIcon={Plus}>
              New report
            </ButtonLink>
          )
        }
      />

      {mine ? <SubmissionsTabs /> : null}

      {matchingEnabled && photoSearchOpen ? <SearchByPhotoDialog open onClose={() => setPhotoSearchOpen(false)} /> : null}

      <FilterBar filters={filters} onChange={update} onClear={clear} onPhotoSearch={matchingEnabled ? () => setPhotoSearchOpen(true) : undefined} />

      <section aria-label="Results" className={styles.results}>
        {result === null ? (
          <ReportGridSkeleton />
        ) : !result.ok ? (
          <EmptyState
            tone="error"
            title="We could not load the reports"
            action={
              <Button variant="secondary" onClick={reload}>
                Try again
              </Button>
            }
          >
            {result.message}
          </EmptyState>
        ) : result.data.items.length === 0 ? (
          hasAnyFilter ? (
            <EmptyState
              icon={PackageSearch}
              title="No reports match your search"
              action={
                <Button variant="secondary" onClick={clear}>
                  Clear all filters
                </Button>
              }
            >
              Try a different word, or remove a filter to see more.
            </EmptyState>
          ) : (
            <EmptyState icon={PackageSearch} title={emptyTitle}>
              {emptyText}
            </EmptyState>
          )
        ) : (
          <>
            <p className={styles.count} aria-live="polite">
              {result.data.total === 1 ? '1 report' : `${result.data.total} reports`}
            </p>
            <h2 className="visually-hidden">Reports</h2>
            <ReportGrid reports={result.data.items} currentUserId={user?.id} />
            <Pagination page={filters.page} pageCount={result.data.pageCount} onChange={changePage} />
          </>
        )}
      </section>
    </div>
  );
}
