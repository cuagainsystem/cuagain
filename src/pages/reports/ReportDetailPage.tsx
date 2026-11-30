import { useCallback } from 'react';
import { ArrowLeft, PackageSearch } from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { ButtonLink } from '../../components/common/ButtonLink';
import { EmptyState } from '../../components/common/EmptyState';
import { FormNotice } from '../../components/common/FormNotice';
import { PageLoader } from '../../components/common/PageLoader';
import { ReportDetailContent } from '../../components/reports/ReportDetailContent';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { getReport } from '../../services/reportService';
import { ROUTES } from '../../utils/routes';
import styles from '../../components/reports/ReportDetail.module.css';

export function ReportDetailPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { id = '' } = useParams();

  const load = useCallback(() => getReport(id), [id]);
  const { result, reload } = useResource(load);

  const notice = (location.state as { notice?: string } | null)?.notice;

  if (result === null) return <PageLoader label="Loading the report" />;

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
    return (
      <div className="container" style={{ paddingBlock: 'var(--space-8)' }}>
        <EmptyState
          icon={PackageSearch}
          title="Report not found"
          action={
            <ButtonLink to={ROUTES.reports} variant="secondary">
              Browse reports
            </ButtonLink>
          }
        >
          It may have been removed, or you may not have access to it.
        </EmptyState>
      </div>
    );
  }

  const isOwner = user?.id === report.reporterId;

  return (
    <div className={`container ${styles.page}`}>
      <div className={styles.back}>
        <ButtonLink to={ROUTES.reports} variant="ghost" size="sm" leadingIcon={ArrowLeft}>
          Back to browse
        </ButtonLink>
      </div>

      {notice ? <FormNotice tone="warning">{notice}</FormNotice> : null}
      {report.isHidden && isOwner ? (
        <FormNotice tone="warning" title="Hidden by an administrator">
          Other users cannot see this report right now. The office may contact you about it.
        </FormNotice>
      ) : null}

      <ReportDetailContent report={report} onDeleted={() => navigate(ROUTES.myReports, { replace: true })} />
    </div>
  );
}
