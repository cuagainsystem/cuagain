import { useCallback } from 'react';
import { useResource } from '../../hooks/useResource';
import { getHandoverRecord } from '../../services/handoverService';
import { formatDateTime } from '../../utils/formatDate';
import styles from './HandoverRecord.module.css';

/** The saved record of a finished handover: when, who confirmed it, and the photo. Shows nothing if there is none. */
export function HandoverRecordCard({ claimId, className }: { claimId: string; className?: string }) {
  const load = useCallback(() => getHandoverRecord(claimId), [claimId]);
  const { result } = useResource(load);
  const record = result && result.ok ? result.data : null;
  if (!record) return null;

  return (
    <section className={`${styles.card} ${className ?? ''}`} aria-label="Handover record">
      <h2 className={styles.heading}>Handover record</h2>
      <dl className={styles.facts}>
        <div>
          <dt>Confirmed</dt>
          <dd>{formatDateTime(record.confirmedAt)}</dd>
        </div>
        {record.confirmedBy ? (
          <div>
            <dt>Confirmed by</dt>
            <dd>{record.confirmedBy}</dd>
          </div>
        ) : null}
      </dl>
      {record.photoUrl ? <img src={record.photoUrl} alt="Photo taken at the handover" className={styles.photo} /> : null}
    </section>
  );
}
