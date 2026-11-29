import { useCallback, useState } from 'react';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useResource } from '../../hooks/useResource';
import { isSaved, setSaved } from '../../services/watchService';
import { Button } from '../common/Button';
import { FormNotice } from '../common/FormNotice';

/** Saves a report so the person is told in the app when its status changes. */
export function SaveButton({ reportId, userId }: { reportId: string; userId: string }) {
  const load = useCallback(() => isSaved(reportId), [reportId]);
  const { result } = useResource(load);
  const [override, setOverride] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saved = override ?? (result && result.ok ? result.data : false);

  async function toggle() {
    setBusy(true);
    setError(null);
    const next = !saved;
    const outcome = await setSaved(reportId, userId, next);
    setBusy(false);
    if (outcome.ok) setOverride(next);
    else setError(outcome.message);
  }

  return (
    <>
      <Button variant="secondary" leadingIcon={saved ? BookmarkCheck : Bookmark} aria-pressed={saved} onClick={toggle} loading={busy} disabled={result === null}>
        {saved ? 'Saved' : 'Save this report'}
      </Button>
      {error ? <FormNotice tone="error">{error}</FormNotice> : null}
    </>
  );
}
