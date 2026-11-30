import { useCallback } from 'react';
import { PackageSearch } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { ButtonLink } from '../../components/common/ButtonLink';
import { EmptyState } from '../../components/common/EmptyState';
import { PageLoader } from '../../components/common/PageLoader';
import { ReportFormLoader } from '../../components/reports/ReportForm';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { getReport } from '../../services/reportService';
import { reportRoutes, ROUTES } from '../../utils/routes';

function NotAvailable({ title, children }: { title: string; children: string }) {
  return (
    <div className="container" style={{ paddingBlock: 'var(--space-8)' }}>
      <EmptyState
        icon={PackageSearch}
        title={title}
        action={
          <ButtonLink to={ROUTES.myReports} variant="secondary">
            Go to my reports
          </ButtonLink>
        }
      >
        {children}
      </EmptyState>
    </div>
  );
}

/** Route /reports/new/:type */
export function NewReportPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { type } = useParams();

  if (type !== 'lost' && type !== 'found') {
    return <NotAvailable title="That kind of report does not exist">Choose lost or found to start a report.</NotAvailable>;
  }
  if (!user) return null;

  // The key makes React start a fresh form when someone switches between lost and found.
  return (
    <ReportFormLoader
      key={type}
      type={type}
      userId={user.id}
      onSaved={(reportId, notice) => navigate(reportRoutes.detail(reportId), { replace: true, state: notice ? { notice } : undefined })}
    />
  );
}

/** Route /reports/:id/edit */
export function EditReportPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { id = '' } = useParams();

  const load = useCallback(() => getReport(id), [id]);
  const { result, reload } = useResource(load);

  if (result === null) return <PageLoader label="Loading your report" />;

  if (!result.ok) {
    return (
      <div className="container" style={{ paddingBlock: 'var(--space-8)' }}>
        <EmptyState
          tone="error"
          title="We could not load this report"
          action={
            <Button variant="secondary" onClick={reload}>
              Try again
            </Button>
          }
        >
          {result.message}
        </EmptyState>
      </div>
    );
  }

  const report = result.data;
  if (!report) {
    return <NotAvailable title="Report not found">It may have been removed, or you may not have access to it.</NotAvailable>;
  }
  if (!user || report.reporterId !== user.id) {
    return <NotAvailable title="You cannot edit this report">Only the person who made a report can change it.</NotAvailable>;
  }
  if (report.status !== 'open') {
    return (
      <NotAvailable title="This report can no longer be edited">
        Reports can only be changed while they are open. Once someone is reviewing it, it is locked.
      </NotAvailable>
    );
  }

  return (
    <ReportFormLoader
      key={report.id}
      type={report.type}
      userId={user.id}
      initial={report}
      onSaved={(reportId, notice) => navigate(reportRoutes.detail(reportId), { replace: true, state: notice ? { notice } : undefined })}
    />
  );
}
