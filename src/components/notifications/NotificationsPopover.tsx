import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationItem } from '../../services/dashboardService';
import { useLiveResource } from '../../hooks/useLiveResource';
import { refreshUnreadCounts } from '../../hooks/useUnreadCounts';
import { deleteNotification, listNotifications, markAllNotificationsRead } from '../../services/notificationService';
import { formatTimestamp } from '../../utils/formatDate';
import { ROUTES } from '../../utils/routes';
import { Button } from '../common/Button';
import { NotificationDialog } from './NotificationDialog';
import styles from './Notifications.module.css';

const LIVE = [{ table: 'notifications' }] as const;
const SHOWN = 6;

/** The bell in the top bar. It opens a small list, and each notification opens in a dialog, with no page change. */
export function NotificationsPopover({ unread }: { unread: number }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<NotificationItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const { result, reload } = useLiveResource(listNotifications, LIVE);
  const items = open && result && result.ok ? result.data.slice(0, SHOWN) : [];

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function show(item: NotificationItem) {
    setOpen(false);
    setSelected(item);
    setDetailOpen(true);
  }

  async function readAll() {
    await markAllNotificationsRead();
    reload();
    refreshUnreadCounts();
  }

  async function remove(item: NotificationItem) {
    setDetailOpen(false);
    await deleteNotification(item.id);
    reload();
    refreshUnreadCounts();
  }

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.bell}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell aria-hidden="true" />
        {unread > 0 ? <span className={styles.count}>{unread > 99 ? '99+' : unread}</span> : null}
      </button>

      {open ? (
        <section id={panelId} className={styles.panel} aria-label="Recent notifications">
          <header className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Notifications</h2>
            <Button variant="ghost" size="sm" leadingIcon={CheckCheck} onClick={() => void readAll()} disabled={unread === 0}>
              Mark all read
            </Button>
          </header>

          {result === null ? (
            <p className={styles.state}>Loading...</p>
          ) : !result.ok ? (
            <p className={styles.state}>We could not load your notifications. Try again in a moment.</p>
          ) : items.length === 0 ? (
            <p className={styles.state}>Nothing yet. Updates about your reports, claims and messages show up here.</p>
          ) : (
            <ul className={styles.list}>
              {items.map((item) => (
                <li key={item.id}>
                  <button type="button" className={styles.item} data-unread={!item.isRead} onClick={() => show(item)}>
                    <span className={styles.itemTitle}>
                      {item.isRead ? null : <span className={styles.dot} role="img" aria-label="Unread" />}
                      {item.title}
                    </span>
                    {item.body ? <span className={styles.itemBody}>{item.body}</span> : null}
                    <span className={styles.itemTime}>{formatTimestamp(item.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <footer className={styles.panelFoot}>
            <Link to={ROUTES.notifications} onClick={() => setOpen(false)} className={styles.seeAll}>
              See all notifications
            </Link>
          </footer>
        </section>
      ) : null}

      <NotificationDialog item={selected} open={detailOpen} onClose={() => setDetailOpen(false)} onDelete={(item) => void remove(item)} />
    </div>
  );
}
