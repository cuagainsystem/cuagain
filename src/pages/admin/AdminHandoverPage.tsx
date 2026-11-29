import { useCallback, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { QrCode, ScanSearch } from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { ButtonLink } from '../../components/common/ButtonLink';
import { Dialog } from '../../components/common/Dialog';
import { EmptyState } from '../../components/common/EmptyState';
import { FormNotice } from '../../components/common/FormNotice';
import { PageLoader } from '../../components/common/PageLoader';
import { TextField } from '../../components/forms/TextField';
import { useResource } from '../../hooks/useResource';
import { confirmHandover, lookupHandover } from '../../services/handoverService';
import { extractHandoverCode, type HandoverLookup } from '../../types/handover';
import { claimRoutes, handoverRoutes, reportRoutes, ROUTES } from '../../utils/routes';
import styles from './Admin.module.css';

/** Route /admin/handover (type or paste a code) and /admin/handover/:code (opened by scanning). */
export function AdminHandoverPage() {
  const { code } = useParams();
  return code ? <ScannedCode code={code} /> : <EnterCode />;
}

function EnterCode() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const code = extractHandoverCode(text);
    if (!code) {
      setProblem('That does not look like a handover code. Paste the link or the 64 characters shown under the QR code.');
      return;
    }
    navigate(handoverRoutes.scan(code));
  }

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Confirm a handover</h1>
          <p className={styles.lead}>
            Scan the owner&apos;s QR code with a phone camera, or paste the code here. Check their school ID before you confirm.
          </p>
        </div>
      </header>
      <form className={styles.scanCard} onSubmit={submit} noValidate>
        <TextField
          label="Handover code or link"
          icon={QrCode}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setProblem(null);
          }}
          error={problem ?? undefined}
          autoComplete="off"
          spellCheck={false}
        />
        <div>
          <Button type="submit" leadingIcon={ScanSearch}>
            Look up
          </Button>
        </div>
      </form>
    </div>
  );
}

function ScannedCode({ code }: { code: string }) {
  const load = useCallback(() => lookupHandover(code), [code]);
  const { result, reload } = useResource(load);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function confirm() {
    setBusy(true);
    setError(null);
    const outcome = await confirmHandover(code);
    setBusy(false);
    setConfirmOpen(false);
    if (outcome.ok) {
      setDone(true);
      reload();
    } else {
      setError(outcome.message);
    }
  }

  if (result === null) return <PageLoader label="Looking up the code" />;

  if (!result.ok) {
    return (
      <div className="container" style={{ paddingBlock: 'var(--space-8)' }}>
        <EmptyState
          tone="error"
          title="This code could not be used"
          action={
            <ButtonLink to={ROUTES.adminHandover} variant="secondary">Enter another code</ButtonLink>
          }
        >
          {result.message}
        </EmptyState>
      </div>
    );
  }

  const info: HandoverLookup = result.data;
  const blocker = blockedReason(info);

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Confirm a handover</h1>
          <p className={styles.lead}>Check that the person in front of you matches the name below and shows a school ID.</p>
        </div>
      </header>

      {done ? <FormNotice tone="success" title="Handover confirmed">The item is marked as returned and the owner was notified.</FormNotice> : null}
      {error ? <FormNotice tone="error">{error}</FormNotice> : null}
      {blocker && !done ? <FormNotice tone="warning" title="This handover cannot be confirmed">{blocker}</FormNotice> : null}

      <section className={styles.scanCard} aria-label="Handover details">
        <dl className={styles.scanFacts}>
          <div>
            <dt>Item</dt>
            <dd>{info.itemTitle}</dd>
          </div>
          <div>
            <dt>Found at</dt>
            <dd>{info.itemLocation}</dd>
          </div>
          <div>
            <dt>Collected by</dt>
            <dd>
              {info.claimantUsername} <Badge tone="neutral">{info.claimantType}</Badge>
            </dd>
          </div>
          <div>
            <dt>Claim status</dt>
            <dd style={{ textTransform: 'capitalize' }}>{info.claimStatus.replace(/_/g, ' ')}</dd>
          </div>
        </dl>
        <div className={styles.scanActions}>
          <Button onClick={() => setConfirmOpen(true)} disabled={Boolean(blocker) || busy}>
            Confirm handover
          </Button>
          <ButtonLink to={claimRoutes.adminDetail(info.claimId)} variant="ghost">Open the claim</ButtonLink>
          <ButtonLink to={reportRoutes.detail(info.reportId)} variant="ghost">Open the report</ButtonLink>
        </div>
      </section>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm the handover?"
        description="This marks the item as returned and closes any other claims on it. It cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={confirm} loading={busy}>
              Confirm handover
            </Button>
          </>
        }
      >
        <p className={styles.message}>
          {info.itemTitle} to {info.claimantUsername}
        </p>
      </Dialog>
    </div>
  );
}

function blockedReason(info: HandoverLookup): string | null {
  if (info.alreadyUsed || info.claimStatus === 'completed') return 'This code was already used. The item has been handed over.';
  if (info.isOwnClaim) return 'This is your own claim. Another administrator must confirm it.';
  if (info.claimStatus !== 'approved') return 'This claim is not approved, so the item cannot be handed over.';
  return null;
}
