import { useCallback, useState } from 'react';
import { Check, Eye, Flag, Search, Trash2, X } from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Dialog } from '../../components/common/Dialog';
import { EmptyState } from '../../components/common/EmptyState';
import { FormNotice } from '../../components/common/FormNotice';
import { PageLoader } from '../../components/common/PageLoader';
import { TextAreaField } from '../../components/forms/TextAreaField';
import communication from '../../components/communication/Communication.module.css';
import { useLiveResource } from '../../hooks/useLiveResource';
import { refreshUnreadCounts } from '../../hooks/useUnreadCounts';
import { listReportedItems, reviewAbuseReport } from '../../services/communityService';
import { ABUSE_REASONS, type AbuseReportItem, type ReportedMessageState, type ReportStatus, type ReviewAction } from '../../types/communication';
import type { BadgeTone } from '../../types/ui';
import { formatTimestamp } from '../../utils/formatDate';
import styles from './ReportedMessages.module.css';

const LIVE = [{ table: 'abuse_reports' }, { table: 'community_messages' }, { table: 'messages' }] as const;

const KIND_LABEL = { community_message: 'Community chat message', private_message: 'Private message', user: 'Person' } as const;

const STATUS: Record<ReportStatus, { label: string; tone: BadgeTone }> = {
  open: { label: 'New', tone: 'warning' },
  in_review: { label: 'In review', tone: 'info' },
  resolved: { label: 'Resolved', tone: 'success' },
  actioned: { label: 'Message removed', tone: 'success' },
  dismissed: { label: 'Dismissed', tone: 'neutral' },
};

const MESSAGE_STATE: Record<ReportedMessageState, { label: string; tone: BadgeTone }> = {
  visible: { label: 'Still visible', tone: 'warning' },
  deleted_by_sender: { label: 'Deleted by the sender', tone: 'neutral' },
  removed_by_admin: { label: 'Removed by an administrator', tone: 'neutral' },
  missing: { label: 'No longer exists', tone: 'neutral' },
};

type Pending = { report: AbuseReportItem; action: Exclude<ReviewAction, 'start_review'> };

const DIALOG_COPY: Record<Pending['action'], { title: string; description: string; confirm: string }> = {
  dismiss: { title: 'Dismiss this report', description: 'Use this when the report needs no action.', confirm: 'Dismiss report' },
  resolve: { title: 'Mark as resolved', description: 'Use this once you have looked into it and dealt with it. Add a note for the record.', confirm: 'Mark resolved' },
  remove_message: {
    title: 'Remove this message?',
    description: 'The message is removed for everyone in the conversation and the report is closed. A copy of the text stays with the report as evidence.',
    confirm: 'Remove message',
  },
};

export function AdminReportedMessagesPage() {
  const [scope, setScope] = useState<'messages' | 'people'>('messages');
  const [handled, setHandled] = useState(false);
  const load = useCallback(() => listReportedItems(scope, handled), [scope, handled]);
  const { result, reload } = useLiveResource(load, LIVE, 15000);

  const [pending, setPending] = useState<Pending | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(id: string, action: ReviewAction, text: string): Promise<boolean> {
    setBusy(id);
    setError(null);
    const outcome = await reviewAbuseReport(id, action, text);
    setBusy(null);
    if (!outcome.ok) {
      setError(outcome.message);
      reload();
      return false;
    }
    reload();
    refreshUnreadCounts();
    return true;
  }

  async function confirm() {
    if (!pending) return;
    if (await run(pending.report.id, pending.action, note)) {
      setPending(null);
      setNote('');
    }
  }

  function choose(report: AbuseReportItem, action: Pending['action']) {
    setPending({ report, action });
    setNote('');
    setError(null);
  }

  return (
    <div className={`container ${communication.page}`}>
      <header className={communication.header}>
        <div className={communication.headerText}>
          <h1 className={communication.title}>Reported messages</h1>
          <p className={communication.lead}>Messages that people reported. The text is kept exactly as it was when it was reported, even if the sender deletes it later.</p>
        </div>
      </header>

      <div className={styles.scope}>
        <div className={communication.tabs} role="tablist" aria-label="Report status">
          <button type="button" role="tab" className={communication.tab} aria-selected={!handled} onClick={() => setHandled(false)}>
            Needs review
          </button>
          <button type="button" role="tab" className={communication.tab} aria-selected={handled} onClick={() => setHandled(true)}>
            Handled
          </button>
        </div>
        <div className={communication.tabs} role="group" aria-label="What was reported">
          <button type="button" className={communication.tab} aria-pressed={scope === 'messages'} data-active={scope === 'messages'} onClick={() => setScope('messages')}>
            Messages
          </button>
          <button type="button" className={communication.tab} aria-pressed={scope === 'people'} data-active={scope === 'people'} onClick={() => setScope('people')}>
            People
          </button>
        </div>
      </div>

      {error && !pending ? <FormNotice tone="error">{error}</FormNotice> : null}

      {result === null ? (
        <PageLoader label="Loading reports" />
      ) : !result.ok ? (
        <EmptyState tone="error" title="We could not load the reports" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
          {result.message}
        </EmptyState>
      ) : result.data.length === 0 ? (
        <EmptyState icon={Flag} title={handled ? 'Nothing handled yet' : scope === 'messages' ? 'No reported messages to review' : 'No reported people to review'}>
          {handled ? 'Reports you resolve, dismiss or act on are listed here.' : 'When someone reports a message or a person, it appears here.'}
        </EmptyState>
      ) : (
        <ul className={styles.list}>
          {result.data.map((report) => {
            const status = STATUS[report.status];
            const state = report.messageState ? MESSAGE_STATE[report.messageState] : null;
            const active = report.status === 'open' || report.status === 'in_review';
            const working = busy === report.id;
            return (
              <li key={report.id} className={styles.card} aria-label={`${KIND_LABEL[report.kind]} reported by ${report.reporterName}`}>
                <div className={styles.head}>
                  <div className={styles.headText}>
                    <span className={styles.kind}>{KIND_LABEL[report.kind]}</span>
                    <span className={styles.when}>Reported {formatTimestamp(report.createdAt)}</span>
                  </div>
                  <Badge tone={status.tone}>{status.label}</Badge>
                </div>

                <div className={styles.grid}>
                  <div className={styles.block}>
                    {report.kind === 'user' ? null : (
                      <>
                        <span className={styles.label}>Reported message</span>
                        <p className={styles.quote}>{report.snapshot ?? 'The text was not kept.'}</p>
                        <dl className={styles.facts}>
                          {report.messageSentAt ? (
                            <div className={styles.fact}>
                              <dt>Sent</dt>
                              <dd>{formatTimestamp(report.messageSentAt)}</dd>
                            </div>
                          ) : null}
                          {state ? (
                            <div className={styles.fact}>
                              <dt>Now</dt>
                              <dd>
                                <Badge tone={state.tone}>{state.label}</Badge>
                              </dd>
                            </div>
                          ) : null}
                        </dl>
                      </>
                    )}
                    <span className={styles.label}>Why it was reported</span>
                    <dl className={styles.facts}>
                      <div className={styles.fact}>
                        <dt>Reason</dt>
                        <dd>{ABUSE_REASONS.find((item) => item.value === report.reason)?.label ?? report.reason}</dd>
                      </div>
                      {report.details ? (
                        <div className={styles.fact}>
                          <dt>Details</dt>
                          <dd>{report.details}</dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>

                  <div className={styles.block}>
                    <span className={styles.label}>{report.kind === 'user' ? 'Reported person' : 'Sent by'}</span>
                    <dl className={styles.facts}>
                      <div className={styles.fact}>
                        <dt>Username</dt>
                        <dd>{report.targetName}</dd>
                      </div>
                      <div className={styles.fact}>
                        <dt>Email</dt>
                        <dd>{report.targetEmail}</dd>
                      </div>
                      <div className={styles.fact}>
                        <dt>Account</dt>
                        <dd>{report.targetAccountStatus}</dd>
                      </div>
                      <div className={styles.fact}>
                        <dt>Reports</dt>
                        <dd>{report.targetReportCount === 1 ? 'This is the only report' : `${report.targetReportCount} reports against this person`}</dd>
                      </div>
                    </dl>
                    <span className={styles.label}>Reported by</span>
                    <dl className={styles.facts}>
                      <div className={styles.fact}>
                        <dt>Username</dt>
                        <dd>{report.reporterName}</dd>
                      </div>
                    </dl>
                  </div>
                </div>

                {report.handledNote ? <p className={styles.note}>Note: {report.handledNote}</p> : null}

                {active ? (
                  <div className={styles.actions}>
                    {report.status === 'open' ? (
                      <Button variant="secondary" leadingIcon={Search} onClick={() => void run(report.id, 'start_review', '')} loading={working}>
                        Start review
                      </Button>
                    ) : null}
                    {report.kind !== 'user' && report.messageState === 'visible' ? (
                      <Button leadingIcon={Trash2} onClick={() => choose(report, 'remove_message')} disabled={working}>
                        Remove message
                      </Button>
                    ) : null}
                    <Button variant="secondary" leadingIcon={Check} onClick={() => choose(report, 'resolve')} disabled={working}>
                      Mark resolved
                    </Button>
                    <Button variant="ghost" leadingIcon={X} onClick={() => choose(report, 'dismiss')} disabled={working}>
                      Dismiss
                    </Button>
                  </div>
                ) : (
                  <span className={styles.when}>
                    <Eye size={12} aria-hidden="true" /> Handled {report.handledAt ? formatTimestamp(report.handledAt) : ''}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={pending !== null}
        onClose={() => (busy ? undefined : setPending(null))}
        title={pending ? DIALOG_COPY[pending.action].title : 'Report'}
        description={pending ? DIALOG_COPY[pending.action].description : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)} disabled={busy !== null}>
              Cancel
            </Button>
            <Button onClick={confirm} loading={busy !== null}>
              {pending ? DIALOG_COPY[pending.action].confirm : 'Save'}
            </Button>
          </>
        }
      >
        <div className={communication.dialogStack}>
          {pending?.report.snapshot ? <p className={communication.quote}>{pending.report.snapshot}</p> : null}
          <TextAreaField label="Note (optional)" value={note} maxLength={500} rows={3} onChange={(event) => setNote(event.target.value)} />
          {error ? <FormNotice tone="error">{error}</FormNotice> : null}
        </div>
      </Dialog>
    </div>
  );
}
