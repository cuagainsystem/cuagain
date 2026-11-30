import { Link } from 'react-router-dom';
import { ArrowUpRight, PackageCheck, SearchX } from 'lucide-react';
import { reportRoutes } from '../../utils/routes';
import styles from './ReportChoiceCards.module.css';

/** Two big doors: "I lost something" and "I found something". Used on the overview and the Submit a report page. */
export function ReportChoiceCards() {
  return (
    <div className={styles.cards}>
      <Link to={reportRoutes.newReport('lost')} className={styles.card}>
        <span className={styles.icon} aria-hidden="true">
          <SearchX />
        </span>
        <span className={styles.text}>
          <span className={styles.title}>I lost something</span>
          <span className={styles.hint}>Post a lost item report</span>
        </span>
        <ArrowUpRight className={styles.arrow} aria-hidden="true" />
      </Link>
      <Link to={reportRoutes.newReport('found')} className={styles.card}>
        <span className={styles.icon} aria-hidden="true">
          <PackageCheck />
        </span>
        <span className={styles.text}>
          <span className={styles.title}>I found something</span>
          <span className={styles.hint}>Help return an item</span>
        </span>
        <ArrowUpRight className={styles.arrow} aria-hidden="true" />
      </Link>
    </div>
  );
}
