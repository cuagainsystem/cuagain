import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '../common/Button';
import { Dialog } from '../common/Dialog';
import { FormNotice } from '../common/FormNotice';
import styles from './Communication.module.css';

type DeleteMessageDialogProps = {
  /** The message about to be deleted, or null when the dialog is closed. */
  message: { id: string; body: string } | null;
  onClose: () => void;
  /** Returns an error to show, or null when the message was deleted. */
  onConfirm: (id: string) => Promise<string | null>;
};

/** Asks before deleting one of your own messages for everyone. */
export function DeleteMessageDialog({ message, onClose, onConfirm }: DeleteMessageDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!message || busy) return;
    setBusy(true);
    setError(null);
    const problem = await onConfirm(message.id);
    setBusy(false);
    if (problem) setError(problem);
    else onClose();
  }

  function close() {
    if (busy) return;
    setError(null);
    onClose();
  }

  return (
    <Dialog
      open={message !== null}
      onClose={close}
      title="Delete this message for everyone?"
      description="It will be removed from the conversation for everyone in it. This cannot be undone."
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button leadingIcon={Trash2} onClick={confirm} loading={busy}>
            Delete for everyone
          </Button>
        </>
      }
    >
      <div className={styles.dialogStack}>
        {message ? <p className={styles.quote}>{message.body}</p> : null}
        {error ? <FormNotice tone="error">{error}</FormNotice> : null}
      </div>
    </Dialog>
  );
}
