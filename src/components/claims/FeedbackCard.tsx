import { useCallback, useState, type FormEvent } from 'react';
import { Send, Star } from 'lucide-react';
import { useResource } from '../../hooks/useResource';
import { getMyFeedback, submitFeedback } from '../../services/feedbackService';
import { FEEDBACK_COMMENT_MAX, FEEDBACK_ISSUES, type FeedbackIssue } from '../../types/feedback';
import { Button } from '../common/Button';
import { FormNotice } from '../common/FormNotice';
import { SelectField } from '../forms/SelectField';
import { TextAreaField } from '../forms/TextAreaField';
import styles from './Claims.module.css';

export function Stars({ value }: { value: number }) {
  return (
    <span className={styles.stars} role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={18} aria-hidden="true" data-on={n <= value} />
      ))}
    </span>
  );
}

/** Shown to the owner once the handover is complete. One answer per claim. */
export function FeedbackCard({ claimId, userId }: { claimId: string; userId: string }) {
  const load = useCallback(() => getMyFeedback(claimId), [claimId]);
  const { result, reload } = useResource(load);
  const [rating, setRating] = useState(0);
  const [issue, setIssue] = useState<FeedbackIssue | ''>('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ratingError, setRatingError] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (rating === 0) {
      setRatingError(true);
      return;
    }
    setBusy(true);
    setError(null);
    const outcome = await submitFeedback({ claimId, userId, rating, issue: issue || null, comment });
    setBusy(false);
    if (outcome.ok) reload();
    else setError(outcome.message);
  }

  const given = result && result.ok ? result.data : null;

  return (
    <section className={styles.handoverCard} aria-labelledby="feedback-heading">
      <h2 id="feedback-heading" className={styles.handoverTitle}>
        How did it go?
      </h2>

      {result === null ? <p className={styles.handoverText}>Loading.</p> : null}
      {result && !result.ok ? <FormNotice tone="error">{result.message}</FormNotice> : null}

      {given ? (
        <div className={styles.feedbackDone}>
          <Stars value={given.rating} />
          <p className={styles.handoverText}>Thank you for your feedback. It helps us make recovery easier for everyone.</p>
          {given.comment ? <p className={styles.handoverText}>{given.comment}</p> : null}
        </div>
      ) : null}

      {result && result.ok && !given ? (
        <form className={styles.feedbackForm} onSubmit={submit} noValidate>
          <p className={styles.handoverText}>Your item was handed over. Tell us how the process felt. This is private and only administrators can read it.</p>
          <fieldset className={styles.ratingSet}>
            <legend>Your rating</legend>
            <div className={styles.ratingRow}>
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className={styles.ratingStar} data-on={n <= rating}>
                  <input
                    type="radio"
                    name="rating"
                    value={n}
                    aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
                    checked={rating === n}
                    onChange={() => {
                      setRating(n);
                      setRatingError(false);
                    }}
                  />
                  <Star size={28} aria-hidden="true" />
                </label>
              ))}
            </div>
            {ratingError ? <p className={styles.fieldError} role="alert">Choose a rating from 1 to 5.</p> : null}
          </fieldset>
          <SelectField
            label="Anything we should improve? (optional)"
            placeholder="Nothing in particular"
            options={FEEDBACK_ISSUES.map((item) => ({ value: item.value, label: item.label }))}
            value={issue}
            onChange={(event) => setIssue(event.target.value as FeedbackIssue | '')}
          />
          <TextAreaField
            label="Comment (optional)"
            value={comment}
            maxLength={FEEDBACK_COMMENT_MAX}
            hint={`${comment.length} of ${FEEDBACK_COMMENT_MAX}`}
            onChange={(event) => setComment(event.target.value)}
          />
          {error ? <FormNotice tone="error">{error}</FormNotice> : null}
          <div>
            <Button type="submit" leadingIcon={Send} loading={busy}>
              Send feedback
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
