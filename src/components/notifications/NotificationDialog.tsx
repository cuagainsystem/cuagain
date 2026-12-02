import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Trash2 } from 'lucide-react';
import type { NotificationItem } from '../../services/dashboardService';
import { refreshUnreadCounts } from '../../hooks/useUnreadCounts';
import { markNotificationRead } from '../../services/notificationService';
import { formatTimestamp } from '../../utils/formatDate';
import { Button } from '../common/Button';
import { Dialog } from '../common/Dialog';
import { useReportDialogs } from '../reports/reportDialogsContext';
import { actionFor } from './notificationLink';
import styles from './Notifications.module.css';

type NotificationDialogProps = {
  /** The notification to show. Kept after closing so the dialog can fade out with its text still in place. */
  item: NotificationItem | null;
  open: boolean;
  onClose: () => void;
  /** Called when the person deletes it from inside the dialog. */
  onDelete?: (item: NotificationItem) => void;
};

/** One notification in full: title, message, time, and the action that fits it. Opening it marks it as read. */
export function NotificationDialog({ item, open, onClose, onDelete }: NotificationDialogProps) {
  const navigate = useNavigate();
  const reportDialogs = useReportDialogs();

  const id = item?.id;
  const alreadyRead = item?.isRead ?? true;
  useEffect(() => {
    if (!open || !id || alreadyRead) return;
    void markNotificationRead(id).then(refreshUnreadCounts);
  }, [open, id, alreadyRead]);

  const action = item ? actionFor(item) : null;

  function runAction() {
    if (!action) return;
    onClose();
    // An item opens right here over the current page. Everything else goes to its own page.
    if (action.reportId && reportDialogs) reportDialogs.openReport(action.reportId);
    else navigate(action.to);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={item?.title ?? 'Notification'}
      description={item ? formatTimestamp(item.createdAt) : undefined}
      footer={
        <>
          {item && onDelete ? (
            <Button variant="secondary" className={styles.deleteButton} leadingIcon={Trash2} onClick={() => onDelete(item)}>
              Delete
            </Button>
          ) : null}
          <Button variant={action ? 'secondary' : 'primary'} onClick={onClose}>
            Close
          </Button>
          {action ? (
            <Button trailingIcon={ArrowRight} onClick={runAction}>
              {action.label}
            </Button>
          ) : null}
        </>
      }
    >
      {item?.body ? <p className={styles.dialogText}>{item.body}</p> : <p className={styles.dialogText}>There are no more details for this update.</p>}
    </Dialog>
  );
}
