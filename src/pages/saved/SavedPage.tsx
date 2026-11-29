import { Bookmark } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { ButtonLink } from '../../components/common/ButtonLink';
import { EmptyState } from '../../components/common/EmptyState';
import { ReportGrid, ReportGridSkeleton } from '../../components/reports/ReportGrid';
import listStyles from '../../components/reports/ReportListView.module.css';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { listSaved } from '../../services/watchService';
import { ROUTES } from '../../utils/routes';

/** Route /saved */
export function SavedPage() {
  const { user } = useAuth();
  const { result, reload } = useResource(listSaved);

  return (
    <div className={`container ${listStyles.page}`}>
      <header className={listStyles.header}>
        <div className={listStyles.headerText}>
          <span className="eyebrow">Your list</span>
          <h1 className={listStyles.title}>Saved items</h1>
          <p className={listStyles.lead}>Reports you are keeping an eye on. We tell you in the app when one of them changes status.</p>
        </div>
      </header>

      <section aria-label="Saved reports" className={listStyles.results}>
        {result === null ? (
          <ReportGridSkeleton count={3} />
        ) : !result.ok ? (
          <EmptyState tone="error" title="We could not load your saved items" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
            {result.message}
          </EmptyState>
        ) : result.data.length === 0 ? (
          <EmptyState
            icon={Bookmark}
            title="Nothing saved yet"
            action={<ButtonLink to={ROUTES.reports}>Browse reports</ButtonLink>}
          >
            Open any report and choose Save this report to follow it here.
          </EmptyState>
        ) : (
          <ReportGrid reports={result.data} currentUserId={user?.id} />
        )}
      </section>
    </div>
  );
}
