import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';
import { useResource } from '../../hooks/useResource';
import { getMyHandoverCode } from '../../services/handoverService';
import { handoverRoutes } from '../../utils/routes';
import { Button } from '../common/Button';
import { FormNotice } from '../common/FormNotice';
import styles from './Claims.module.css';

/*
  The QR image holds only a link with a random code. It is drawn in the browser, so the code
  is never sent to another website. Anyone holding the code can start the handover, so the
  screen asks the owner to show it only to staff.
*/
export function HandoverQr({ claimId }: { claimId: string }) {
  const load = useCallback(() => getMyHandoverCode(claimId), [claimId]);
  const { result, reload } = useResource(load);
  const [image, setImage] = useState<string | null>(null);
  const [drawFailed, setDrawFailed] = useState(false);

  const code = result && result.ok ? result.data : null;

  useEffect(() => {
    if (!code) return;
    let active = true;
    QRCode.toDataURL(`${window.location.origin}${handoverRoutes.scan(code)}`, { margin: 2, width: 264, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (active) setImage(url);
      })
      .catch(() => {
        if (active) setDrawFailed(true);
      });
    return () => {
      active = false;
    };
  }, [code]);

  return (
    <section className={styles.handoverCard} aria-labelledby="handover-heading">
      <h2 id="handover-heading" className={styles.handoverTitle}>
        Handover code
      </h2>
      {result === null ? <p className={styles.handoverText}>Preparing your code.</p> : null}
      {result && !result.ok ? (
        <FormNotice tone="error" title="Your code is not ready">
          <p>{result.message}</p>
          <Button variant="secondary" size="sm" onClick={reload}>
            Try again
          </Button>
        </FormNotice>
      ) : null}
      {code ? (
        <div className={styles.qrBlock}>
          {image ? <img className={styles.qrImage} src={image} width={264} height={264} alt="QR code for your item handover" /> : null}
          {!image && !drawFailed ? <p className={styles.handoverText}>Drawing the code.</p> : null}
          {drawFailed ? <FormNotice tone="warning" title="The picture could not be drawn">Read the code below to the staff instead.</FormNotice> : null}
          <p className={styles.handoverText}>
            <QrCode aria-hidden="true" size={16} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            Show this to the staff when you collect the item. They will check your school ID, then confirm the handover.
            Do not share or post it: anyone with this code can start your handover.
          </p>
          <details className={styles.qrText}>
            <summary>Show the code as text</summary>
            <code>{code.match(/.{1,8}/g)?.join(' ')}</code>
          </details>
        </div>
      ) : null}
    </section>
  );
}
