import { useCallback, useState } from 'react';
import { CalendarDays, ClipboardList, Clock, ExternalLink, HandHelping, MapPin, MessageCircle, Pencil, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { Button } from '../common/Button';
import { ButtonLink } from '../common/ButtonLink';
import { Dialog } from '../common/Dialog';
import { FormNotice } from '../common/FormNotice';
import { ReportTypeBadge } from '../common/ReportTypeBadge';
import { StatusBadge } from '../common/StatusBadge';
import { RequestMessageDialog } from '../communication/RequestMessageDialog';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { getMyLiveClaimId } from '../../services/claimService';
import { matchingEnabled } from '../../services/matchService';
import { deleteReport } from '../../services/reportService';
import type { ReportDetail } from '../../types/report';
import { ITEM_CATEGORIES } from '../../utils/categories';
import { formatReportDate } from '../../utils/formatDate';
import { claimRoutes, reportRoutes } from '../../utils/routes';
import { MatchesPanel } from './MatchesPanel';
import { SaveButton } from './SaveButton';
import styles from './ReportDetail.module.css';

type ReportDetailContentProps = {
  report: ReportDetail;
  /** In a dialog the title lives in the dialog header, and a link to the full page is offered. */
  inDialog?: boolean;
  /** Called after the owner deletes the report. */
  onDeleted: () => void;
};

/** Everything about one report: photos, facts, and the actions that fit the viewer. Shared by the full page and the details dialog. */
export function ReportDetailContent({ report, inDialog = false, onDeleted }: ReportDetailContentProps) {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const [messageOpen, setMessageOpen] = useState(false);
  // A new key each time the dialog opens, so it always starts as an empty form.
  const [messageKey, setMessageKey] = useState(0);
  const [requestSent, setRequestSent] = useState(false);
  const loadClaim = useCallback(() => getMyLiveClaimId(userId, report.id), [userId, report.id]);
  const { result: claimResult } = useResource(loadClaim);
  const myClaim = claimResult && claimResult.ok ? claimResult.data : null;

  const [selectedPhoto, setSelectedPhoto] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const category = ITEM_CATEGORIES[report.categorySlug];
  const CategoryIcon = category.icon;
  const isOwner = user?.id === report.reporterId;
  const canManage = isOwner && report.status === 'open';
  const canBeClaimed = !isOwner && report.type === 'found' && (report.status === 'open' || report.status === 'under_review');
  const photos = report.photos.filter((photo) => photo.url);
  const activePhoto = photos[Math.min(selectedPhoto, Math.max(0, photos.length - 1))];
  const dateLabel = report.type === 'lost' ? 'Date lost' : 'Date found';
  const locationLabel = report.type === 'lost' ? 'Last known location' : 'Found at';

  async function confirmDelete() {
    setDeleting(true);
    setDeleteError(null);

    const removed = await deleteReport(report.id);
    setDeleting(false);

    if (removed.ok) {
      setConfirmOpen(false);
      onDeleted();
    } else {
      setDeleteError(removed.message);
    }
  }

  return (
    <>
      <div className={inDialog ? `${styles.layout} ${styles.layoutDialog}` : styles.layout}>
        <section className={styles.gallery} aria-label="Photos">
          <div className={styles.stage}>
            {activePhoto ? (
              <img src={activePhoto.url} alt={`Photo of ${report.title}`} />
            ) : (
              <div className={styles.noPhoto}>
                <CategoryIcon aria-hidden="true" />
                <p>{category.restrictsPublicImage ? 'Photo hidden for privacy' : 'No photo added'}</p>
              </div>
            )}
          </div>

          {photos.length > 1 ? (
            <ul className={styles.thumbs}>
              {photos.map((photo, index) => (
                <li key={photo.id}>
                  <button
                    type="button"
                    className={styles.thumb}
                    data-active={photo === activePhoto}
                    onClick={() => setSelectedPhoto(index)}
                    aria-label={`Show photo ${index + 1} of ${photos.length}`}
                    aria-pressed={photo === activePhoto}
                  >
                    <img src={photo.url} alt="" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {isOwner && category.restrictsPublicImage && photos.length > 0 ? (
            <p className={styles.privateNote}>
              <ShieldCheck aria-hidden="true" />
              Only you and the lost and found office can see this photo.
            </p>
          ) : null}
        </section>

        <section className={styles.info} aria-label="Report details">
          <div className={styles.badges}>
            <ReportTypeBadge type={report.type} />
            <StatusBadge status={report.status} />
          </div>

          <p className={styles.category}>
            <CategoryIcon aria-hidden="true" />
            {category.label}
          </p>

          {inDialog ? (
            <h3 className={styles.title}>{report.title}</h3>
          ) : (
            <h1 className={styles.title}>{report.title}</h1>
          )}

          <div className={styles.block}>
            <h2 className={styles.blockTitle}>Description</h2>
            <p className={styles.text}>{report.description}</p>
          </div>

          {report.identifyingCharacteristics ? (
            <div className={styles.block}>
              <h2 className={styles.blockTitle}>Identifying characteristics</h2>
              <p className={styles.text}>{report.identifyingCharacteristics}</p>
            </div>
          ) : null}

          <dl className={styles.facts}>
            <div className={styles.fact}>
              <dt>
                <MapPin aria-hidden="true" />
                {locationLabel}
              </dt>
              <dd>{report.location}</dd>
            </div>
            <div className={styles.fact}>
              <dt>
                <CalendarDays aria-hidden="true" />
                {dateLabel}
              </dt>
              <dd>{formatReportDate(report.occurredOn)}</dd>
            </div>
            <div className={styles.fact}>
              <dt>
                <UserRound aria-hidden="true" />
                Reported by
              </dt>
              <dd>{isOwner ? 'You' : report.reporterName}</dd>
            </div>
            <div className={styles.fact}>
              <dt>
                <Clock aria-hidden="true" />
                Posted
              </dt>
              <dd>{formatReportDate(report.createdAt.slice(0, 10))}</dd>
            </div>
            {report.type === 'found' ? (
              <div className={styles.fact}>
                <dt>
                  <HandHelping aria-hidden="true" />
                  Item location
                </dt>
                <dd>{report.handedToOffice ? 'Handed to the lost and found office' : 'Still with the finder'}</dd>
              </div>
            ) : null}
          </dl>

          {inDialog ? (
            <div className={styles.actions}>
              <ButtonLink to={reportRoutes.detail(report.id)} variant="ghost" size="sm" leadingIcon={ExternalLink}>
                Open full page
              </ButtonLink>
            </div>
          ) : null}

          {canManage ? (
            <div className={styles.actions}>
              <ButtonLink to={reportRoutes.edit(report.id)} leadingIcon={Pencil}>
                Edit report
              </ButtonLink>
              <Button variant="secondary" leadingIcon={Trash2} onClick={() => setConfirmOpen(true)}>
                Delete report
              </Button>
            </div>
          ) : null}

          {isOwner && !canManage ? (
            <FormNotice tone="info">This report is locked because it is no longer open, so it cannot be edited or deleted.</FormNotice>
          ) : null}

          {!isOwner && user ? (
            <div className={styles.actions}>
              <SaveButton reportId={report.id} userId={user.id} />
            </div>
          ) : null}

          {canBeClaimed ? (
            <div className={styles.claim}>
              {myClaim ? (
                <>
                  <h2 className={styles.blockTitle}>You have claimed this item</h2>
                  <p className={styles.text}>Open your claim to follow its progress or answer questions.</p>
                  <ButtonLink to={claimRoutes.detail(myClaim.id)} leadingIcon={ClipboardList}>
                    View your claim
                  </ButtonLink>
                </>
              ) : (
                <>
                  <h2 className={styles.blockTitle}>Is this yours?</h2>
                  <p className={styles.text}>
                    Send a claim and explain how you know it is yours. An administrator checks every claim before the
                    item is handed over.
                  </p>
                  <ButtonLink to={reportRoutes.claim(report.id)} leadingIcon={HandHelping}>
                    Claim this item
                  </ButtonLink>
                </>
              )}
            </div>
          ) : null}

          {!isOwner ? (
            <div className={styles.claim}>
              <h2 className={styles.blockTitle}>Have a question?</h2>
              <p className={styles.text}>
                Ask {report.reporterName} privately. They will see a short request first and can accept or decline.
              </p>
              <Button
                variant={inDialog ? 'primary' : 'secondary'}
                leadingIcon={MessageCircle}
                disabled={requestSent}
                onClick={() => {
                  setMessageKey((key) => key + 1);
                  setMessageOpen(true);
                }}
              >
                {requestSent ? 'Request sent' : 'Request to Message'}
              </Button>
            </div>
          ) : null}
        </section>
      </div>

      {canManage && matchingEnabled ? <MatchesPanel reportId={report.id} otherKind={report.type === 'lost' ? 'found' : 'lost'} categorySlug={report.categorySlug} /> : null}

      {!isOwner && user ? (
        <RequestMessageDialog
          key={messageKey}
          open={messageOpen}
          onClose={() => setMessageOpen(false)}
          onSent={() => setRequestSent(true)}
          userId={user.id}
          recipientId={report.reporterId}
          recipientName={report.reporterName}
          reportId={report.id}
        />
      ) : null}

      <Dialog
        open={confirmOpen}
        onClose={() => (deleting ? undefined : setConfirmOpen(false))}
        title="Delete this report?"
        description="The report and its photos will be removed for good. This cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={deleting}>
              Keep report
            </Button>
            <Button leadingIcon={Trash2} onClick={confirmDelete} loading={deleting}>
              Delete report
            </Button>
          </>
        }
      >
        {deleteError ? <FormNotice tone="error">{deleteError}</FormNotice> : null}
      </Dialog>
    </>
  );
}
