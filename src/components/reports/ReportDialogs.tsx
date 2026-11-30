import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, PackageCheck, SearchX, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { getReport } from '../../services/reportService';
import type { ReportType } from '../../types/report';
import { Button } from '../common/Button';
import { Dialog } from '../common/Dialog';
import { EmptyState } from '../common/EmptyState';
import { PageLoader } from '../common/PageLoader';
import { ReportDetailContent } from './ReportDetailContent';
import { ReportFormLoader } from './ReportForm';
import { ReportDialogsContext, type ReportDialogs } from './reportDialogsContext';
import styles from './ReportDialogs.module.css';

function DetailsBody({ reportId, onDeleted }: { reportId: string; onDeleted: () => void }) {
  const load = useCallback(() => getReport(reportId), [reportId]);
  const { result, reload } = useResource(load);

  if (result === null) return <PageLoader label="Loading the item" />;
  if (!result.ok) {
    return (
      <EmptyState tone="error" title="We could not load this item" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
        {result.message}
      </EmptyState>
    );
  }
  if (!result.data) {
    return <EmptyState title="Item not found">It may have been removed, or you may not have access to it.</EmptyState>;
  }
  return <ReportDetailContent report={result.data} inDialog onDeleted={onDeleted} />;
}

function TypeChoice({ value, onChange, disabled }: { value: ReportType; onChange: (type: ReportType) => void; disabled: boolean }) {
  const options: { type: ReportType; label: string; icon: typeof SearchX }[] = [
    { type: 'lost', label: 'I lost something', icon: SearchX },
    { type: 'found', label: 'I found something', icon: PackageCheck },
  ];
  return (
    <div className={styles.typeChoice} role="radiogroup" aria-label="Type of report">
      {options.map(({ type, label, icon: Icon }) => (
        <label key={type} className={styles.typeOption} data-checked={value === type}>
          <input type="radio" name="report-type" value={type} checked={value === type} disabled={disabled} onChange={() => onChange(type)} />
          <Icon aria-hidden="true" />
          {label}
        </label>
      ))}
    </div>
  );
}

/*
  The two dialogs of the student portal: one report's details, and the new report form.
  Pages ask for them through useReportDialogs(), so a card or a button never needs to leave the page.
*/
export function ReportDialogsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [version, setVersion] = useState(0);

  // Details. The id is kept after closing so the text does not vanish during the fade-out.
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  // New report.
  const [formOpen, setFormOpen] = useState(false);
  const [formType, setFormType] = useState<ReportType>('lost');
  const [formKey, setFormKey] = useState(0);
  const [formBusy, setFormBusy] = useState(false);
  const busyRef = useRef(false);

  // Following a link inside a dialog (for example "Open full page") must not leave it open on the next page.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setDetailOpen(false);
  }

  const [toast, setToast] = useState<{ text: string; reportId?: string } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((next: { text: string; reportId?: string }) => {
    setToast(next);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 7000);
  }, []);

  const openReport = useCallback((reportId: string) => {
    setDetailId(reportId);
    setDetailOpen(true);
  }, []);

  const openNewReport = useCallback((type?: ReportType) => {
    setFormType(type ?? 'lost');
    setFormKey((key) => key + 1);
    setFormOpen(true);
  }, []);

  const api = useMemo<ReportDialogs>(() => ({ openReport, openNewReport, version }), [openReport, openNewReport, version]);

  function closeForm() {
    if (!busyRef.current) setFormOpen(false);
  }

  function onBusyChange(busy: boolean) {
    busyRef.current = busy;
    setFormBusy(busy);
  }

  function onSaved(reportId: string, notice?: string) {
    busyRef.current = false;
    setFormBusy(false);
    setFormOpen(false);
    setVersion((value) => value + 1);
    showToast({ text: notice ?? 'Your report is published.', reportId });
  }

  return (
    <ReportDialogsContext.Provider value={api}>
      {children}

      <Dialog open={detailOpen} onClose={() => setDetailOpen(false)} title="Item details" size="lg">
        {detailId ? (
          <DetailsBody
            key={detailId}
            reportId={detailId}
            onDeleted={() => {
              setDetailOpen(false);
              setVersion((value) => value + 1);
              showToast({ text: 'Your report was deleted.' });
            }}
          />
        ) : null}
      </Dialog>

      <Dialog
        open={formOpen}
        onClose={closeForm}
        title="New report"
        description="Tell us what happened. A clear photo and details help the right person recognise the item."
        size="lg"
        dismissOnBackdrop={false}
      >
        {user ? (
          <div className={styles.formStack}>
            <TypeChoice value={formType} onChange={setFormType} disabled={formBusy} />
            <ReportFormLoader
              key={formKey}
              mode="dialog"
              type={formType}
              userId={user.id}
              onSaved={onSaved}
              onCancel={closeForm}
              onBusyChange={onBusyChange}
            />
          </div>
        ) : null}
      </Dialog>

      {toast ? (
        <div className={styles.toast} role="status">
          <CheckCircle2 aria-hidden="true" />
          <span>{toast.text}</span>
          {toast.reportId ? (
            <button type="button" className={styles.toastAction} onClick={() => { openReport(toast.reportId as string); setToast(null); }}>
              View
            </button>
          ) : null}
          <button type="button" className={styles.toastClose} onClick={() => setToast(null)} aria-label="Dismiss message">
            <X aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </ReportDialogsContext.Provider>
  );
}
