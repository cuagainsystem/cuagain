import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, PackageCheck, SearchX } from 'lucide-react';
import { reportRoutes } from '../../utils/routes';
import { useReportDialogs } from './reportDialogsContext';
import styles from './ReportChoiceCards.module.css';

type ChoiceProps = { type: 'lost' | 'found'; onOpen?: (type: 'lost' | 'found') => void; children: ReactNode };

/** Opens the report dialog when one is available, and otherwise links to the report page. */
function Choice({ type, onOpen, children }: ChoiceProps) {
  if (onOpen) {
    return (
      <button type="button" className={styles.card} onClick={() => onOpen(type)}>
        {children}
      </button>
    );
  }
  return (
    <Link to={reportRoutes.newReport(type)} className={styles.card}>
      {children}
    </Link>
  );
}

/** Two big doors: "I lost something" and "I found something". Used on the overview and the Submit a report page. */
export function ReportChoiceCards() {
  const dialogs = useReportDialogs();
  return (
    <div className={styles.cards}>
      <Choice type="lost" onOpen={dialogs?.openNewReport}>
        <span className={styles.icon} aria-hidden="true">
          <SearchX />
        </span>
        <span className={styles.text}>
          <span className={styles.title}>I lost something</span>
          <span className={styles.hint}>Post a lost item report</span>
        </span>
        <ArrowUpRight className={styles.arrow} aria-hidden="true" />
      </Choice>
      <Choice type="found" onOpen={dialogs?.openNewReport}>
        <span className={styles.icon} aria-hidden="true">
          <PackageCheck />
        </span>
        <span className={styles.text}>
          <span className={styles.title}>I found something</span>
          <span className={styles.hint}>Help return an item</span>
        </span>
        <ArrowUpRight className={styles.arrow} aria-hidden="true" />
      </Choice>
    </div>
  );
}
