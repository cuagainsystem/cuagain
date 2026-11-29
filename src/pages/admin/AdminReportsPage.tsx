import { useCallback, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Copy, EyeOff, Eye, FileText, Search } from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Dialog } from '../../components/common/Dialog';
import { EmptyState } from '../../components/common/EmptyState';
import { FormNotice } from '../../components/common/FormNotice';
import { PageLoader } from '../../components/common/PageLoader';
import { Pagination } from '../../components/common/Pagination';
import { StatusBadge } from '../../components/common/StatusBadge';
import { SelectField } from '../../components/forms/SelectField';
import { TextAreaField } from '../../components/forms/TextAreaField';
import { TextField } from '../../components/forms/TextField';
import { useResource } from '../../hooks/useResource';
import { adminMarkDuplicate, adminSetReportHidden, adminSetReportStatus, listAdminReports, listUnclaimedReports } from '../../services/adminService';
import { ADMIN_PAGE_SIZE, type AdminReport, type ReportFilters } from '../../types/admin';
import type { ReportStatus } from '../../types/report';
import { formatReportDate } from '../../utils/formatDate';
import { REPORT_STATUS_LABELS, REPORT_TYPE_LABELS, REPORT_TYPE_TONES } from '../../utils/reportLabels';
import { reportRoutes, ROUTES } from '../../utils/routes';
import styles from './Admin.module.css';

const NO_FILTERS: ReportFilters = { search: '', type: '', status: '', visibility: '' };
const STATUS_OPTIONS = (Object.keys(REPORT_STATUS_LABELS) as ReportStatus[]).map((value) => ({ value, label: REPORT_STATUS_LABELS[value] }));

type Action = { kind: 'hide' | 'unhide' | 'duplicate'; report: AdminReport };

export function AdminReportsPage() {
  const [params, setParams] = useSearchParams();
  const unclaimedOnly = params.get('preset') === 'unclaimed';
  const [draft, setDraft] = useState<ReportFilters>(NO_FILTERS);
  const [filters, setFilters] = useState<ReportFilters>(NO_FILTERS);
  const [page, setPage] = useState(1);
  const load = useCallback(() => (unclaimedOnly ? listUnclaimedReports() : listAdminReports(filters, page)), [unclaimedOnly, filters, page]);
  const { result, reload } = useResource(load);

  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState('');
  const [original, setOriginal] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  function apply(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setFilters(draft);
  }

  function reset() {
    setDraft(NO_FILTERS);
    setFilters(NO_FILTERS);
    setPage(1);
    setParams({}, { replace: true });
  }

  function open(next: Action) {
    setAction(next);
    setNote('');
    setOriginal('');
    setError(null);
  }

  async function changeStatus(report: AdminReport, status: ReportStatus) {
    setRowError(null);
    const outcome = await adminSetReportStatus(report.id, status);
    if (!outcome.ok) setRowError(outcome.message);
    reload();
  }

  async function confirm() {
    if (!action) return;
    setBusy(true);
    setError(null);
    const outcome =
      action.kind === 'duplicate'
        ? await adminMarkDuplicate(action.report.id, original, note)
        : await adminSetReportHidden(action.report.id, action.kind === 'hide', note);
    setBusy(false);
    if (!outcome.ok) {
      setError(outcome.message);
      return;
    }
    setAction(null);
    reload();
  }

  const pageCount = result && result.ok && !unclaimedOnly ? Math.max(1, Math.ceil(result.data.total / ADMIN_PAGE_SIZE)) : 1;

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Reports</h1>
        <p className={styles.lead}>Review listings, hide inappropriate ones, merge duplicates and correct statuses.</p>
      </header>

      {unclaimedOnly ? (
        <FormNotice tone="info">
          Showing found items nobody has claimed for more than 5 days, counted from the day they were reported.{' '}
          <button type="button" onClick={reset} style={{ all: 'unset', cursor: 'pointer', textDecoration: 'underline', fontWeight: 600 }}>Show all reports</button>
        </FormNotice>
      ) : (
        <form className={styles.filters} onSubmit={apply} role="search" aria-label="Find reports">
          <TextField label="Title" placeholder="Search by title" icon={Search} value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} />
          <SelectField label="Type" placeholder="Lost and found" value={draft.type} options={[{ value: 'lost', label: 'Lost' }, { value: 'found', label: 'Found' }]} onChange={(e) => setDraft({ ...draft, type: e.target.value as ReportFilters['type'] })} />
          <SelectField label="Status" placeholder="Any status" value={draft.status} options={STATUS_OPTIONS} onChange={(e) => setDraft({ ...draft, status: e.target.value as ReportFilters['status'] })} />
          <SelectField label="Visibility" placeholder="Visible and hidden" value={draft.visibility} options={[{ value: 'visible', label: 'Visible' }, { value: 'hidden', label: 'Hidden' }]} onChange={(e) => setDraft({ ...draft, visibility: e.target.value as ReportFilters['visibility'] })} />
          <div className={styles.filterActions}>
            <Button type="submit" leadingIcon={Search}>Search</Button>
            <Button type="button" variant="ghost" onClick={reset}>Clear</Button>
          </div>
        </form>
      )}

      {rowError ? <FormNotice tone="error">{rowError}</FormNotice> : null}

      {result === null ? (
        <PageLoader label="Loading reports" />
      ) : !result.ok ? (
        <EmptyState tone="error" title="We could not load reports" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
          {result.message}
        </EmptyState>
      ) : result.data.items.length === 0 ? (
        <EmptyState icon={FileText} title="No reports match">{unclaimedOnly ? 'Every found item has been claimed or is recent.' : 'Try a different search or clear the filters.'}</EmptyState>
      ) : (
        <>
          <p className={styles.muted} aria-live="polite">{result.data.total} {result.data.total === 1 ? 'report' : 'reports'}</p>
          <ul className={styles.list}>
            {result.data.items.map((report) => (
              <li key={report.id} className={styles.item}>
                <div className={styles.itemMain}>
                  <Link to={reportRoutes.detail(report.id)} className={styles.itemTitle}>{report.title}</Link>
                  <span className={styles.badges}>
                    <Badge tone={REPORT_TYPE_TONES[report.type]}>{REPORT_TYPE_LABELS[report.type]}</Badge>
                    <StatusBadge status={report.status} />
                    {report.isHidden ? <Badge tone="warning">Hidden</Badge> : null}
                  </span>
                  <span className={styles.facts}>
                    <span>By {report.reporterName}</span>
                    <span>{report.categoryLabel}</span>
                    <span>Reported {formatReportDate(report.createdAt)}</span>
                  </span>
                  {report.moderationNote ? <span className={styles.muted}>Note: {report.moderationNote}</span> : null}
                </div>
                <div className={styles.itemActions}>
                  <select
                    className={styles.inlineSelect}
                    aria-label={`Status of ${report.title}`}
                    value={report.status}
                    onChange={(e) => void changeStatus(report, e.target.value as ReportStatus)}
                  >
                    {STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                  <Button variant="secondary" size="sm" leadingIcon={report.isHidden ? Eye : EyeOff} onClick={() => open({ kind: report.isHidden ? 'unhide' : 'hide', report })}>
                    {report.isHidden ? 'Unhide' : 'Hide'}
                  </Button>
                  <Button variant="secondary" size="sm" leadingIcon={Copy} onClick={() => open({ kind: 'duplicate', report })}>Duplicate</Button>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageCount={pageCount} onChange={setPage} />
        </>
      )}

      <Dialog
        open={action !== null}
        onClose={() => (busy ? undefined : setAction(null))}
        title={action?.kind === 'duplicate' ? 'Mark as a duplicate' : action?.kind === 'hide' ? 'Hide this report' : 'Show this report again'}
        description={
          action?.kind === 'duplicate'
            ? 'The report is hidden from everyone but its author, who is told and pointed to the original.'
            : action?.kind === 'hide'
              ? 'It disappears from search and browsing. Its author can still see it. Add a short reason.'
              : 'It becomes visible in search and browsing again.'
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setAction(null)} disabled={busy}>Cancel</Button>
            <Button onClick={confirm} loading={busy}>{action?.kind === 'duplicate' ? 'Mark duplicate' : action?.kind === 'hide' ? 'Hide' : 'Unhide'}</Button>
          </>
        }
      >
        <div className={styles.dialogStack}>
          <p className={styles.message}>{action?.report.title}</p>
          {action?.kind === 'duplicate' ? (
            <TextField label="Original report" hint={`Paste its address, for example ${window.location.origin}${ROUTES.reports}/…`} value={original} onChange={(e) => setOriginal(e.target.value)} />
          ) : null}
          {action?.kind !== 'unhide' ? <TextAreaField label="Note (optional)" value={note} maxLength={300} rows={3} onChange={(e) => setNote(e.target.value)} /> : null}
          {error ? <FormNotice tone="error">{error}</FormNotice> : null}
        </div>
      </Dialog>
    </div>
  );
}
