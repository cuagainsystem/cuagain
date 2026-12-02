import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import type { CategorySlug } from '../../types/category';
import type { ReportMatch } from '../../types/match';
import { ITEM_CATEGORIES } from '../../utils/categories';
import { categoryLabel, explainMatch, LEVEL_LABELS } from '../../utils/matching';
import { reportRoutes } from '../../utils/routes';
import styles from './MatchList.module.css';

type MatchListProps = {
  matches: ReportMatch[];
  /** The category the searched photo or the person's own report belongs to, for the explanation. */
  searchedCategory?: CategorySlug | null;
  /** Also show the one rejected item, so people can see why something was not suggested. */
  showRejected?: boolean;
};

/** Best first. Only real matches are listed; a rejected item is shown, clearly marked, only when asked for. */
export function MatchList({ matches, searchedCategory = null, showRejected = false }: MatchListProps) {
  const shown = matches.filter((match) => match.accepted || showRejected);
  if (shown.length === 0) return null;

  return (
    <ul className={styles.list}>
      {shown.map((match) => {
        const { report } = match;
        const category = ITEM_CATEGORIES[report.categorySlug];
        const hidePhoto = category.restrictsPublicImage || !report.imageUrl;
        const Icon = category.icon;
        return (
          <li key={report.id}>
            <Link to={reportRoutes.detail(report.id)} className={styles.row} data-rejected={!match.accepted}>
              <span className={styles.thumb} aria-hidden="true">
                {hidePhoto ? <Icon /> : <img src={report.imageUrl ?? undefined} alt="" loading="lazy" />}
              </span>
              <span className={styles.text}>
                <span className={styles.title}>{report.title}</span>
                <span className={styles.meta}>
                  <MapPin aria-hidden="true" />
                  {report.location}
                </span>
                <span className={styles.facts}>
                  Category: {categoryLabel(match.categorySlug)}
                  {searchedCategory ? ` · Compared with: ${categoryLabel(searchedCategory)}` : ''}
                </span>
                <span className={styles.why}>{explainMatch(match, searchedCategory)}</span>
              </span>
              <span className={styles.score}>
                <span className={styles.percent}>{match.percent}%</span>
                <span className={match.level === 'very_high' || match.level === 'high' ? styles.strong : match.accepted ? styles.soft : styles.muted}>
                  {match.accepted ? LEVEL_LABELS[match.level] : 'Not a Match'}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
