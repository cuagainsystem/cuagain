import { CalendarDays, ChevronRight, MapPin, QrCode, ShieldCheck } from 'lucide-react';
import type { ClaimSummary } from '../../types/claim';
import type { ListedReport } from '../../types/report';
import { ITEM_CATEGORIES } from '../../utils/categories';
import { VERIFICATION_TEXT } from '../../utils/claimDisplay';
import { formatTimestamp } from '../../utils/formatDate';
import { claimRoutes } from '../../utils/routes';
import { ButtonLink } from '../common/ButtonLink';
import { ClaimStatusBadge } from './ClaimStatusBadge';
import styles from './ClaimCard.module.css';

type ClaimCardProps = { claim: ClaimSummary; item: ListedReport | null };

/** One claim with the item it is for, its status and the actions that fit that status. */
export function ClaimCard({ claim, item }: ClaimCardProps) {
  const category = item ? ITEM_CATEGORIES[item.categorySlug] : null;
  const Icon = category?.icon;
  const showPhoto = item && category && !category.restrictsPublicImage && item.imageUrl;
  const href = claimRoutes.detail(claim.id);

  return (
    <article className={styles.card} aria-label={`Claim for ${claim.reportTitle}`}>
      <div className={styles.thumb} aria-hidden="true">
        {showPhoto ? <img src={item.imageUrl} alt="" loading="lazy" /> : Icon ? <Icon /> : null}
      </div>

      <div className={styles.body}>
        <div className={styles.top}>
          <h2 className={styles.title}>{claim.reportTitle}</h2>
          <ClaimStatusBadge status={claim.status} />
          {claim.status === 'approved' ? <span className={styles.ready}>Ready for handover</span> : null}
        </div>

        <p className={styles.meta}>
          <CalendarDays aria-hidden="true" />
          Submitted {formatTimestamp(claim.createdAt)}
        </p>
        {item ? (
          <p className={styles.meta}>
            <MapPin aria-hidden="true" />
            {category?.label} · {item.location}
          </p>
        ) : null}
        <p className={styles.verification}>
          <ShieldCheck aria-hidden="true" />
          {VERIFICATION_TEXT[claim.status]}
        </p>

        <div className={styles.actions}>
          {claim.status === 'approved' ? (
            <ButtonLink to={href} size="sm" leadingIcon={QrCode}>
              Show handover QR
            </ButtonLink>
          ) : claim.status === 'more_info_required' ? (
            <ButtonLink to={href} size="sm">
              Answer the office
            </ButtonLink>
          ) : null}
          <ButtonLink to={href} size="sm" variant={claim.status === 'approved' || claim.status === 'more_info_required' ? 'ghost' : 'secondary'} trailingIcon={ChevronRight}>
            View details
          </ButtonLink>
        </div>
      </div>
    </article>
  );
}
