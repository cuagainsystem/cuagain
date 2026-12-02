import type { CategorySlug } from '../types/category';
import type { MatchLevel, ReportMatch } from '../types/match';
import { ITEM_CATEGORIES } from './categories';

/*
  A match is a percentage, not just "similar". The database turns the raw closeness into 0 to 100 using
  settings for each kind of comparison (see docs/PHASE8_MATCHING_SETUP.md), and rejects items whose category
  does not fit before any percentage is shown. These bands only name the percentage:

    90 to 100   Very high similarity
    75 to 89    High similarity
    50 to 74    Possible similarity
    below 50    Low similarity, not a match
*/
export const LEVEL_LABELS: Record<MatchLevel, string> = {
  very_high: 'Very High Similarity',
  high: 'High Similarity',
  possible: 'Possible Similarity',
  low: 'Low Similarity / Not a Match',
};

export function levelFor(percent: number): MatchLevel {
  if (percent >= 90) return 'very_high';
  if (percent >= 75) return 'high';
  if (percent >= 50) return 'possible';
  return 'low';
}

export function hasVisibleMatches(matches: { accepted: boolean }[]): boolean {
  return matches.some((match) => match.accepted);
}

export function categoryLabel(slug: CategorySlug | null | undefined): string {
  return slug ? ITEM_CATEGORIES[slug].label : 'Unknown';
}

/** A short, honest reason in plain words for why an item was or was not suggested. */
export function explainMatch(match: ReportMatch, searchedCategory: CategorySlug | null): string {
  const other = categoryLabel(match.categorySlug);
  const mine = searchedCategory ? categoryLabel(searchedCategory) : null;
  const basis =
    match.comparedAs === 'cross' ? ' A photo was compared with a written description, so this is less certain.' : '';

  if (!match.accepted && match.reason === 'different_category') {
    const categories = `different categories${mine ? ` (${mine} and ${other})` : ''}`;
    return match.percent >= 50
      ? `The items belong to ${categories}, so they are not treated as a match even though the photos look somewhat alike (${match.percent}%).`
      : `The items belong to ${categories} and look different, so they are not treated as a match.`;
  }
  if (!match.accepted) {
    return `The categories fit, but the items look quite different (${match.percent}% similar), so this is not treated as a match.`;
  }
  if (match.sameCategory) {
    return `Both are in the ${other} category and look alike (${match.percent}% similar). Compare the details before you act.${basis}`;
  }
  return `The categories are close${mine ? ` (${mine} and ${other})` : ''} and the items look alike (${match.percent}% similar). Compare the details before you act.${basis}`;
}
