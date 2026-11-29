import { useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus } from 'lucide-react';
import { searchByPhoto } from '../../services/matchService';
import type { ReportMatch } from '../../types/match';
import type { ReportType } from '../../types/report';
import { ACCEPTED_IMAGE_TYPES } from '../../utils/imagePrep';
import { Button } from '../common/Button';
import { Dialog } from '../common/Dialog';
import { FormNotice } from '../common/FormNotice';
import { SegmentedControl } from '../forms/SegmentedControl';
import { hasVisibleMatches } from '../../utils/matching';
import { MatchList } from './MatchList';
import styles from './SearchByPhotoDialog.module.css';

type Scope = 'any' | ReportType;

/** Pick a photo from the device and see open reports that look like it. The photo is not saved anywhere. */
export function SearchByPhotoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [scope, setScope] = useState<Scope>('any');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<ReportMatch[] | null>(null);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setBusy(true);
    setError(null);
    setMatches(null);
    const outcome = await searchByPhoto(file, scope === 'any' ? null : scope);
    setBusy(false);

    if (!outcome.ok) setError(outcome.message);
    else setMatches(outcome.data);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Search by photo"
      description="Choose a photo of an item and we will show open reports that look like it. The photo is only used for this search and is not saved."
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className={styles.body}>
        <SegmentedControl<Scope>
          legend="Which reports to search"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'any', label: 'All' },
            { value: 'found', label: 'Found items' },
            { value: 'lost', label: 'Lost items' },
          ]}
        />

        <input ref={inputRef} type="file" accept={ACCEPTED_IMAGE_TYPES.join(',')} className="visually-hidden" onChange={onFile} aria-label="Choose a photo" />
        <Button leadingIcon={ImagePlus} onClick={() => inputRef.current?.click()} disabled={busy}>
          {busy ? 'Searching...' : 'Choose a photo'}
        </Button>

        {error ? <FormNotice tone="error">{error}</FormNotice> : null}

        {matches === null ? null : hasVisibleMatches(matches) ? (
          <MatchList matches={matches} />
        ) : (
          <p className={styles.empty}>Nothing similar was found. Try a clearer photo, or browse the list.</p>
        )}
      </div>
    </Dialog>
  );
}
