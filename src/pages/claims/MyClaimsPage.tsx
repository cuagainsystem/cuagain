import { useCallback, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { ButtonLink } from '../../components/common/ButtonLink';
import { EmptyState } from '../../components/common/EmptyState';
import { PageLoader } from '../../components/common/PageLoader';
import { PageHeading } from '../../components/shell/PageHeading';
import { ClaimCard } from '../../components/claims/ClaimCard';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { listMyClaims } from '../../services/claimService';
import { loadListedReports } from '../../services/reportCards';
import { failure, success, type Result } from '../../services/result';
import type { ClaimSummary } from '../../types/claim';
import type { ListedReport } from '../../types/report';
import { CLAIM_FILTERS, matchesFilter, type ClaimFilter } from '../../utils/claimDisplay';
import { ROUTES } from '../../utils/routes';
import styles from './ClaimPages.module.css';

type ClaimWithItem = { claim: ClaimSummary; item: ListedReport | null };

/** Your claims: every claim you sent, with the item, its status and what you can do next. */
export function MyClaimsPage() {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const [filter, setFilter] = useState<ClaimFilter>('all');

  const load = useCallback(async (): Promise<Result<ClaimWithItem[]>> => {
    const claims = await listMyClaims(userId);
    if (!claims.ok) return failure(claims.message);
    const cards = await loadListedReports([...new Set(claims.data.map((claim) => claim.reportId))]);
    const byId = new Map(cards.map((card) => [card.id, card]));
    return success(claims.data.map((claim) => ({ claim, item: byId.get(claim.reportId) ?? null })));
  }, [userId]);
  const { result, reload } = useResource(load);

  const all = result && result.ok ? result.data : [];
  const shown = all.filter(({ claim }) => matchesFilter(claim.status, filter));
  const countFor = (value: ClaimFilter) => all.filter(({ claim }) => matchesFilter(claim.status, value)).length;

  return (
    <div className={`container ${styles.page} ${styles.narrow}`}>
      <PageHeading title="Your claims" lead="Items you asked to claim, and where each request stands." />

      {result === null ? (
        <PageLoader label="Loading your claims" />
      ) : !result.ok ? (
        <EmptyState tone="error" title="We could not load your claims" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
          {result.message}
        </EmptyState>
      ) : all.length === 0 ? (
        <EmptyState icon={ClipboardList} title="You have not claimed anything" action={<ButtonLink to={ROUTES.reports}>Browse found items</ButtonLink>}>
          If you see something that is yours, open it and choose &quot;Claim this item&quot;.
        </EmptyState>
      ) : (
        <>
          <div className={styles.filters} role="group" aria-label="Filter claims by status">
            {CLAIM_FILTERS.filter((item) => item.value === 'all' || countFor(item.value) > 0 || item.value === filter).map((item) => (
              <button key={item.value} type="button" className={styles.filter} aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}>
                {item.label}
                <span className={styles.filterCount}>{countFor(item.value)}</span>
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <EmptyState icon={ClipboardList} title="No claims here">
              None of your claims have this status.
            </EmptyState>
          ) : (
            <ul className={styles.claimList}>
              {shown.map(({ claim, item }) => (
                <li key={claim.id}>
                  <ClaimCard claim={claim} item={item} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
