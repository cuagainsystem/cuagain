import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, ScanSearch } from 'lucide-react';
import { searchByPhoto, searchWithEmbedding } from '../../services/matchService';
import type { CategorySlug } from '../../types/category';
import type { PhotoSearchOutcome } from '../../types/match';
import type { ReportType } from '../../types/report';
import { CATEGORY_SLUGS, ITEM_CATEGORIES } from '../../utils/categories';
import { ACCEPTED_IMAGE_TYPES } from '../../utils/imagePrep';
import { categoryLabel, hasVisibleMatches } from '../../utils/matching';
import { Button } from '../common/Button';
import { Dialog } from '../common/Dialog';
import { FormNotice } from '../common/FormNotice';
import { SegmentedControl } from '../forms/SegmentedControl';
import { SelectField } from '../forms/SelectField';
import { MatchList } from './MatchList';
import styles from './SearchByPhotoDialog.module.css';

type Scope = 'any' | ReportType;

const AUTO = '';
const NOT_SURE = 'unknown';

/** Pick a photo from the device and see open reports that look like it. The photo is not saved anywhere. */
export function SearchByPhotoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [scope, setScope] = useState<Scope>('any');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<PhotoSearchOutcome | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string>(AUTO);
  const type = scope === 'any' ? null : scope;

  // The preview only exists on this device; release it when it changes or the dialog closes.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setBusy(true);
    setError(null);
    setOutcome(null);
    setChosen(AUTO);
    setPreview(URL.createObjectURL(file));
    const result = await searchByPhoto(file, type);
    setBusy(false);

    if (!result.ok) setError(result.message);
    else setOutcome(result.data);
  }

  async function onCategory(value: string) {
    if (!outcome) return;
    setChosen(value);
    setBusy(true);
    setError(null);
    const category: CategorySlug | null = value === AUTO ? (outcome.detected?.category ?? null) : value === NOT_SURE ? null : (value as CategorySlug);
    const result = await searchWithEmbedding(outcome.embedding, type, category);
    setBusy(false);
    if (!result.ok) setError(result.message);
    else setOutcome({ ...outcome, matches: result.data, usedCategory: category });
  }

  const detected = outcome?.detected ?? null;
  const found = outcome ? hasVisibleMatches(outcome.matches) : false;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Search by photo"
      description="Choose a photo of an item. We name what it is first, then show open reports of a fitting category with a similarity percentage. The photo is only used for this search and is not saved."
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
          {busy ? 'Searching...' : preview ? 'Choose another photo' : 'Choose a photo'}
        </Button>

        {error ? <FormNotice tone="error">{error}</FormNotice> : null}

        {preview ? (
          <div className={styles.scan}>
            <img src={preview} alt="The photo you chose" className={styles.preview} />
            <div className={styles.scanText}>
              <p className={styles.detected}>
                <ScanSearch aria-hidden="true" />
                {outcome
                  ? detected?.category
                    ? `Detected: ${detected.label} (${categoryLabel(detected.category)})`
                    : 'We could not tell what this is for sure.'
                  : 'Looking at your photo...'}
              </p>
              {outcome ? (
                <SelectField
                  label="Search in category"
                  value={chosen}
                  onChange={(event) => void onCategory(event.target.value)}
                  disabled={busy}
                  hint={detected?.category ? 'Wrong? Choose the right one and the results update.' : 'Pick a category for a more accurate search.'}
                  options={[
                    { value: AUTO, label: detected?.category ? `Detected (${categoryLabel(detected.category)})` : 'Automatic' },
                    { value: NOT_SURE, label: 'Not sure (stricter results)' },
                    ...CATEGORY_SLUGS.map((slug) => ({ value: slug, label: ITEM_CATEGORIES[slug].label })),
                  ]}
                />
              ) : null}
            </div>
          </div>
        ) : null}

        {outcome === null ? null : found ? (
          <MatchList matches={outcome.matches} searchedCategory={outcome.usedCategory} />
        ) : (
          <>
            <p className={styles.empty}>No similar items found. Nothing in a fitting category looks close enough. Try a clearer photo, change the category, or browse the list.</p>
            {outcome.matches.length > 0 ? (
              <div>
                <p className={styles.closest}>Closest item we checked (not a match)</p>
                <MatchList matches={outcome.matches} searchedCategory={outcome.usedCategory} showRejected />
              </div>
            ) : null}
          </>
        )}
      </div>
    </Dialog>
  );
}
