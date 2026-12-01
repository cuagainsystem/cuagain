import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { UserDot } from './UserDot';
import styles from './Chat.module.css';

export type MessageAction = {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
};

type MessageBubbleProps = {
  mine: boolean;
  body: string;
  /** A deleted message shows its notice, has no menu and cannot be reported. */
  deleted: boolean;
  time: string;
  /** Name shown above the first message of a run from someone else (community chat). */
  authorName?: string;
  /** Used for the small avatar beside other people's messages. */
  avatarName: string;
  /** Where this message sits inside a run of messages from the same person. */
  runStart: boolean;
  runEnd: boolean;
  showAvatar: boolean;
  /** What the menu offers. Empty means there is nothing to do with this message. */
  actions: MessageAction[];
  optionsLabel: string;
};

const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 8;

/*
  One chat message. The three dots (or a long press on the bubble) open a small menu with the
  actions the screen decided are allowed. The screen only decides what to SHOW: the database is
  what actually refuses a delete from anyone but the sender.
*/
export function MessageBubble({ mine, body, deleted, time, authorName, avatarName, runStart, runEnd, showAvatar, actions, optionsLabel }: MessageBubbleProps) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const bubbleRef = useRef<HTMLParagraphElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ timer: number; x: number; y: number } | null>(null);
  const justLongPressed = useRef(false);

  const menuAvailable = !deleted && actions.length > 0;

  const openMenu = useCallback(() => {
    const anchor = bubbleRef.current?.getBoundingClientRect();
    if (!anchor) return;
    const width = 220;
    const left = Math.min(Math.max(8, mine ? anchor.right - width : anchor.left), window.innerWidth - width - 8);
    const below = anchor.bottom + 6;
    const top = below + 56 * actions.length + 8 > window.innerHeight ? Math.max(8, anchor.top - 6 - 56 * actions.length) : below;
    setPlace({ top, left });
    setOpen(true);
  }, [actions.length, mine]);

  const closeMenu = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  // Close on outside press, scroll or resize; Escape is handled on the menu itself.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    }
    const close = () => setOpen(false);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  useEffect(() => () => window.clearTimeout(press.current?.timer), []);

  function cancelPress() {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  }

  function onPointerDown(event: ReactPointerEvent) {
    if (!menuAvailable || event.button > 0) return;
    cancelPress();
    press.current = {
      x: event.clientX,
      y: event.clientY,
      timer: window.setTimeout(() => {
        press.current = null;
        justLongPressed.current = true;
        openMenu();
      }, LONG_PRESS_MS),
    };
  }

  function onPointerMove(event: ReactPointerEvent) {
    const start = press.current;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE) cancelPress();
  }

  // A long press on a phone also asks the browser for its own menu; ours replaces it.
  function onContextMenu(event: { preventDefault: () => void }) {
    if (menuAvailable && (press.current || justLongPressed.current)) event.preventDefault();
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (event.key === 'Tab') {
      closeMenu(false);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
      const index = items.indexOf(document.activeElement as HTMLElement);
      const next = event.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
      items[next]?.focus();
    }
  }

  const dots = menuAvailable ? (
    <button
      ref={triggerRef}
      type="button"
      className={styles.dots}
      aria-label={optionsLabel}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={() => (open ? closeMenu(false) : openMenu())}
    >
      <MoreHorizontal aria-hidden="true" />
    </button>
  ) : null;

  return (
    <div className={styles.row} data-mine={mine} data-run-start={runStart} data-run-end={runEnd}>
      {mine ? null : showAvatar ? <UserDot name={avatarName} size="xs" /> : <span className={styles.avatarGap} aria-hidden="true" />}
      <div className={styles.rowBody}>
        {authorName && runStart ? <span className={styles.author}>{authorName}</span> : null}
        <div className={styles.bubbleLine}>
          {mine ? dots : null}
          <p
            ref={bubbleRef}
            className={styles.bubble}
            data-mine={mine}
            data-deleted={deleted}
            data-run-start={runStart}
            data-run-end={runEnd}
            title={time}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={cancelPress}
            onPointerCancel={cancelPress}
            onPointerLeave={cancelPress}
            onContextMenu={onContextMenu}
            onClickCapture={(event) => {
              if (justLongPressed.current) {
                justLongPressed.current = false;
                event.preventDefault();
                event.stopPropagation();
              }
            }}
          >
            {body}
          </p>
          {mine ? null : dots}
        </div>
        {runEnd ? <span className={styles.time}>{time}</span> : null}
      </div>

      {open && place
        ? createPortal(
            <div ref={menuRef} className={styles.menu} role="menu" aria-label="Message actions" style={{ top: place.top, left: place.left }} onKeyDown={onMenuKeyDown}>
              {actions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  data-danger={action.danger ? 'true' : undefined}
                  onClick={() => {
                    closeMenu(false);
                    action.onSelect();
                  }}
                >
                  <action.icon aria-hidden="true" />
                  {action.label}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
