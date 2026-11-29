import { useCallback, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { useResource } from '../../hooks/useResource';
import { getSimilarReports, indexReport } from '../../services/matchService';
import { Button } from '../common/Button';
import { FormNotice } from '../common/FormNotice';
import { hasVisibleMatches } from '../../utils/matching';
import { MatchList } from './MatchList';
import styles from './MatchesPanel.module.css';

/** Shown to the owner of an open report: other open reports that look like it. */
export function MatchesPanel({ reportId, otherKind }: { reportId: string; otherKind: 'lost' | 'found' }) {
  const load = useCallback(() => getSimilarReports(reportId), [reportId]);
  const { result, reload } = useResource(load);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function refresh() {
    setRefreshing(true);
    setNotice(null);
    const indexed = await indexReport(reportId);
    if (!indexed.ok) setNotice(indexed.message);
    reload();
    setRefreshing(false);
  }

  const matches = result && result.ok ? result.data : null;

  return (
    <section className={styles.panel} aria-labelledby="matches-title">
      <header className={styles.header}>
        <h2 id="matches-title" className={styles.title}>
          <Sparkles aria-hidden="true" />
          Possible matches
        </h2>
        <Button variant="ghost" size="sm" leadingIcon={RefreshCw} onClick={refresh} disabled={refreshing}>
          {refreshing ? 'Checking...' : 'Refresh matches'}
        </Button>
      </header>
      <p className={styles.note}>
        These are suggestions only. Open a report and compare the details before you act on it.
      </p>

      {notice ? <FormNotice tone="info">{notice}</FormNotice> : null}

      {result === null ? (
        <p className={styles.note}>Looking for similar {otherKind} items...</p>
      ) : !result.ok ? (
        <FormNotice tone="info">{result.message}</FormNotice>
      ) : matches && hasVisibleMatches(matches) ? (
        <MatchList matches={matches} />
      ) : (
        <p className={styles.note}>No similar {otherKind} items yet. New reports are checked when you open this page again.</p>
      )}
    </section>
  );
}
