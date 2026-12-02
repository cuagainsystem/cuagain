import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Camera, CheckCircle2, ImagePlus, QrCode, ScanLine, ScanSearch, Trash2 } from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { ButtonLink } from '../../components/common/ButtonLink';
import { Dialog } from '../../components/common/Dialog';
import { EmptyState } from '../../components/common/EmptyState';
import { FormNotice } from '../../components/common/FormNotice';
import { PageLoader } from '../../components/common/PageLoader';
import { TextField } from '../../components/forms/TextField';
import { useResource } from '../../hooks/useResource';
import { HandoverRecordCard } from '../../components/claims/HandoverRecordCard';
import { QrScannerDialog } from '../../components/claims/QrScannerDialog';
import { confirmHandover, discardHandoverPhoto, lookupHandover, uploadHandoverPhoto } from '../../services/handoverService';
import { extractHandoverCode, type HandoverLookup } from '../../types/handover';
import { ACCEPTED_IMAGE_TYPES } from '../../utils/imagePrep';
import { formatDateTime } from '../../utils/formatDate';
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
  const [scanning, setScanning] = useState(false);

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
      <section className={styles.scanCard} aria-label="Scan a QR code">
        <div>
          <Button leadingIcon={ScanLine} onClick={() => setScanning(true)}>
            Scan QR code
          </Button>
        </div>
        <p className={styles.message}>Uses this device&apos;s camera. Or type the code below if the camera is not available.</p>
      </section>
      <QrScannerDialog
        open={scanning}
        onClose={() => setScanning(false)}
        onCode={(found) => {
          setScanning(false);
          navigate(handoverRoutes.scan(found));
        }}
      />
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
  const fileRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [now, setNow] = useState(() => new Date().toISOString());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
      setPhotoProblem('Use a JPG, PNG or WebP photo.');
      return;
    }
    setPhotoProblem(null);
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
  }

  function removePhoto() {
    setPhoto(null);
    setPreview(null);
    setPhotoProblem(null);
  }

  async function confirm(claimId: string) {
    if (!photo) return;
    setBusy(true);
    setError(null);

    const uploaded = await uploadHandoverPhoto(claimId, photo);
    if (!uploaded.ok) {
      setBusy(false);
      setConfirmOpen(false);
      setError(uploaded.message);
      return;
    }

    const outcome = await confirmHandover(code, uploaded.data);
    setBusy(false);
    setConfirmOpen(false);
    if (outcome.ok) {
      setDone(true);
      reload();
    } else {
      setError(outcome.message);
      void discardHandoverPhoto(uploaded.data);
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
  const canReview = !blocker && !busy && Boolean(photo);

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Confirm a handover</h1>
          <p className={styles.lead}>Check that the person in front of you matches the details below and shows a school ID.</p>
        </div>
      </header>

      {done ? <FormNotice tone="success" title="Handover confirmed">The item is marked as returned, the photo is saved with the record, and the owner was notified.</FormNotice> : null}
      {error ? <FormNotice tone="error">{error}</FormNotice> : null}
      {blocker && !done ? <FormNotice tone="warning" title="This handover cannot be confirmed">{blocker}</FormNotice> : null}
      {!blocker && !done ? (
        <FormNotice tone="success" title="QR code verified">
          This code belongs to the claim below, which is approved and ready for handover.
        </FormNotice>
      ) : null}

      <section className={styles.scanCard} aria-label="Handover details">
        <dl className={styles.scanFacts}>
          <div>
            <dt>Student</dt>
            <dd>
              {info.claimantUsername} <Badge tone="neutral">{info.claimantType}</Badge>
            </dd>
          </div>
          <div>
            <dt>Student number (check it against their school ID)</dt>
            <dd>{info.claimantStudentId}</dd>
          </div>
          <div>
            <dt>Item</dt>
            <dd>{info.itemTitle}</dd>
          </div>
          <div>
            <dt>Found at</dt>
            <dd>{info.itemLocation}</dd>
          </div>
          <div>
            <dt>Claim submitted</dt>
            <dd>{formatDateTime(info.claimSubmittedAt)}</dd>
          </div>
          <div>
            <dt>Claim status</dt>
            <dd style={{ textTransform: 'capitalize' }}>{info.claimStatus.replace(/_/g, ' ')}</dd>
          </div>
        </dl>
        <div className={styles.scanActions}>
          <ButtonLink to={claimRoutes.adminDetail(info.claimId)} variant="ghost">Open the claim</ButtonLink>
          <ButtonLink to={reportRoutes.detail(info.reportId)} variant="ghost">Open the report</ButtonLink>
        </div>
      </section>

      {info.alreadyUsed ? <HandoverRecordCard claimId={info.claimId} className={styles.scanCard} /> : null}

      {!info.alreadyUsed && !done ? (
        <section className={styles.scanCard} aria-label="Handover photo">
          <div>
            <h2 className={styles.scanHeading}>Handover photo</h2>
            <p className={styles.message}>Take a photo of the item as it is handed over. It is saved with the handover record.</p>
          </div>

          <input ref={fileRef} type="file" accept={ACCEPTED_IMAGE_TYPES.join(',')} capture="environment" className="visually-hidden" onChange={pickPhoto} aria-label="Choose a handover photo" />

          {preview ? (
            <div className={styles.photoBlock}>
              <img src={preview} alt="Preview of the handover photo" className={styles.photoPreview} />
              <div className={styles.scanActions}>
                <Button variant="secondary" leadingIcon={ImagePlus} onClick={() => fileRef.current?.click()} disabled={busy}>
                  Replace photo
                </Button>
                <Button variant="ghost" leadingIcon={Trash2} onClick={removePhoto} disabled={busy}>
                  Remove photo
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <Button variant="secondary" leadingIcon={Camera} onClick={() => fileRef.current?.click()} disabled={Boolean(blocker)}>
                Take or upload photo
              </Button>
            </div>
          )}
          {photoProblem ? <FormNotice tone="error">{photoProblem}</FormNotice> : null}

          <div className={styles.scanActions}>
            <Button
              onClick={() => {
                setNow(new Date().toISOString());
                setConfirmOpen(true);
              }}
              disabled={!canReview}
            >
              Review and confirm
            </Button>
            {!photo && !blocker ? <p className={styles.message}>Add a photo to continue.</p> : null}
          </div>
        </section>
      ) : null}

      <Dialog
        open={confirmOpen}
        onClose={() => (busy ? undefined : setConfirmOpen(false))}
        title="Confirm the handover?"
        description="Check the summary. Confirming marks the item as returned and closes any other claims on it. It cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button leadingIcon={CheckCircle2} onClick={() => void confirm(info.claimId)} loading={busy}>
              Confirm handover
            </Button>
          </>
        }
      >
        <dl className={styles.scanFacts} aria-label="Handover summary">
          <div>
            <dt>Student</dt>
            <dd>
              {info.claimantUsername} ({info.claimantType}), student number {info.claimantStudentId}
            </dd>
          </div>
          <div>
            <dt>Claimed item</dt>
            <dd>
              {info.itemTitle}, found at {info.itemLocation}
            </dd>
          </div>
          <div>
            <dt>QR code verification</dt>
            <dd>Verified. The code matches this approved claim.</dd>
          </div>
          <div>
            <dt>Handover date and time</dt>
            <dd>{formatDateTime(now)}</dd>
          </div>
          <div>
            <dt>Handover photo</dt>
            <dd>{preview ? <img src={preview} alt="The handover photo you added" className={styles.photoPreview} /> : null}</dd>
          </div>
        </dl>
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
