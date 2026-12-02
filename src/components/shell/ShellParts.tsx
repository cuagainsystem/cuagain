import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, type LucideIcon } from 'lucide-react';
import { signOutUser } from '../../services/authService';
import { ROUTES } from '../../utils/routes';
import { UserDot } from '../communication/UserDot';
import styles from './ShellParts.module.css';

/** The person's initials, name and role line, shown at the top of a sidebar. */
export function ShellAccount({ name, caption }: { name: string; caption: string }) {
  return (
    <div className={styles.account}>
      <UserDot name={name} />
      <div className={styles.accountText}>
        <p className={styles.accountName}>{name}</p>
        <p className={styles.accountCaption}>{caption}</p>
      </div>
    </div>
  );
}

export type FooterLink = { to: string; label: string; icon: LucideIcon };

/** Side links and the sign out button, pinned to the bottom of a sidebar. */
export function ShellFooter({ links, children }: { links: FooterLink[]; children?: ReactNode }) {
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSignOut() {
    setSigningOut(true);
    setError(null);
    const done = await signOutUser();
    setSigningOut(false);
    if (done.ok) navigate(ROUTES.login, { replace: true });
    else setError(done.message);
  }

  return (
    <>
      {links.map(({ to, label, icon: Icon }) => (
        <Link key={to} to={to} className={styles.footerLink}>
          <Icon aria-hidden="true" />
          {label}
        </Link>
      ))}
      {children}
      <button type="button" className={styles.signOut} onClick={onSignOut} disabled={signingOut}>
        <LogOut aria-hidden="true" />
        {signingOut ? 'Signing out...' : 'Sign out'}
      </button>
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </>
  );
}
