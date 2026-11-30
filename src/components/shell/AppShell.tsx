import { Suspense, useEffect, useId, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Logo } from '../common/Logo';
import { PageLoader } from '../common/PageLoader';
import { isItemActive, type ShellGroup } from './shellTypes';
import { classNames } from '../../utils/classNames';
import styles from './AppShell.module.css';

type AppShellProps = {
  /** Small line under the logo, for example "Campus lost and found". */
  tagline: string;
  /** Where the logo leads. */
  homeTo: string;
  /** The account card at the top of the sidebar. */
  account: ReactNode;
  groups: ShellGroup[];
  /** Pinned to the bottom of the sidebar (sign out and side links). */
  sidebarFooter: ReactNode;
  /** The current page name for the breadcrumb. */
  pageTitle: string;
  /** First crumb, for example "CUAgain". */
  rootLabel: string;
  /** Right side of the top bar (search, notifications). */
  topbarEnd?: ReactNode;
  /** Names the landmark for screen readers, for example "Student portal". */
  label: string;
};

/*
  The frame for everything after sign-in: a fixed sidebar and a top bar, the page in the middle.
  On phones the sidebar slides in from the left behind a menu button.
*/
export function AppShell({ tagline, homeTo, account, groups, sidebarFooter, pageTitle, rootLabel, topbarEnd, label }: AppShellProps) {
  const { pathname } = useLocation();
  // The drawer is tied to the page it was opened on, so navigating closes it without an effect.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const setOpen = (next: boolean | ((value: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(open) : next;
    setOpenAt(value ? pathname : null);
  };
  const navId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenAt(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className={styles.shell}>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <aside id={navId} className={styles.sidebar} data-open={open} aria-label={label}>
        <div className={styles.sidebarHead}>
          <Link to={homeTo} className={styles.brand}>
            <Logo size="md" />
          </Link>
          <p className={styles.tagline}>{tagline}</p>
          <button type="button" className={styles.closeButton} onClick={() => setOpen(false)} aria-label="Close menu">
            <X aria-hidden="true" />
          </button>
        </div>

        <div className={styles.account}>{account}</div>

        <nav className={styles.nav} aria-label={label}>
          {groups.map((group) => (
            <div key={group.label} className={styles.group}>
              <p className={styles.groupLabel}>{group.label}</p>
              <ul className={styles.items}>
                {group.items.map((item) => {
                  const active = isItemActive(item, pathname);
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      {item.onSelect ? (
                        <button
                          type="button"
                          className={classNames(styles.item, item.nested && styles.nested)}
                          onClick={() => {
                            setOpenAt(null);
                            item.onSelect?.();
                          }}
                        >
                          <span className={styles.itemIcon} aria-hidden="true">
                            <Icon />
                          </span>
                          <span className={styles.itemLabel}>{item.label}</span>
                          {item.badge ?? null}
                        </button>
                      ) : (
                        <Link
                          to={item.to}
                          className={classNames(styles.item, item.nested && styles.nested)}
                          aria-current={active ? 'page' : undefined}
                        >
                          <span className={styles.itemIcon} aria-hidden="true">
                            <Icon />
                          </span>
                          <span className={styles.itemLabel}>{item.label}</span>
                          {item.badge ?? null}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className={styles.sidebarFooter}>{sidebarFooter}</div>
      </aside>

      {open ? <button type="button" className={styles.backdrop} aria-label="Close menu" onClick={() => setOpen(false)} /> : null}

      <div className={styles.body}>
        <header className={styles.topbar}>
          <button
            type="button"
            className={styles.menuButton}
            onClick={() => setOpen(true)}
            aria-expanded={open}
            aria-controls={navId}
            aria-label="Open menu"
          >
            <Menu aria-hidden="true" />
          </button>
          <p className={styles.crumbs}>
            <span className={styles.crumbRoot}>{rootLabel}</span>
            <span aria-hidden="true" className={styles.crumbSlash}>
              /
            </span>
            <span className={styles.crumbHere}>{pageTitle}</span>
          </p>
          <div className={styles.topbarEnd}>{topbarEnd}</div>
        </header>

        <main id="main-content" className={styles.content} tabIndex={-1}>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
