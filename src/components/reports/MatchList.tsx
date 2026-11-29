import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import type { ReportMatch } from '../../types/match';
import { ITEM_CATEGORIES } from '../../utils/categories';
import { BAND_LABELS, bandFor } from '../../utils/matching';
import { reportRoutes } from '../../utils/routes';
import styles from './MatchList.module.css';

/** Closest reports first. Items below the "similar" cut-off are left out so weak guesses never look like answers. */
export function MatchList({ matches }: { matches: ReportMatch[] }) {
  const shown = matches.flatMap((match) => {
    const band = bandFor(match.similarity);
    return band ? [{ match, band }] : [];
  });

  if (shown.length === 0) return null;

  return (
    <ul className={styles.list}>
      {shown.map(({ match, band }) => {
        const { report } = match;
        const category = ITEM_CATEGORIES[report.categorySlug];
        const hidePhoto = category.restrictsPublicImage || !report.imageUrl;
        const Icon = category.icon;
        return (
          <li key={report.id}>
            <Link to={reportRoutes.detail(report.id)} className={styles.row}>
              <span className={styles.thumb} aria-hidden="true">
                {hidePhoto ? <Icon /> : <img src={report.imageUrl ?? undefined} alt="" loading="lazy" />}
              </span>
              <span className={styles.text}>
                <span className={styles.title}>{report.title}</span>
                <span className={styles.meta}>
                  <MapPin aria-hidden="true" />
                  {report.location}
                </span>
              </span>
              <span className={band === 'very-similar' ? styles.strong : styles.soft}>{BAND_LABELS[band]}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
