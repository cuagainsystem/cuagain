import type { ReactNode } from 'react';
import styles from './PageHeading.module.css';

type PageHeadingProps = {
  title: string;
  lead?: string;
  /** Buttons on the right of the title (for example "New report"). */
  actions?: ReactNode;
  /** Set to false when the page already has its own h1 elsewhere. */
  level?: 1 | 2;
};

/** The title block every portal page starts with: heading, one line of help, and optional buttons. */
export function PageHeading({ title, lead, actions, level = 1 }: PageHeadingProps) {
  const Tag = level === 1 ? 'h1' : 'h2';
  return (
    <header className={styles.heading}>
      <div className={styles.text}>
        <Tag className={styles.title}>{title}</Tag>
        {lead ? <p className={styles.lead}>{lead}</p> : null}
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </header>
  );
}
