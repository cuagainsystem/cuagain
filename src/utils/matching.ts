/*
  How close two items look is a number from about 0 to 1. These cut-offs are STARTING points:
  run scripts/eval-matching.mjs on real campus photos and adjust them (see docs/PHASE8_MATCHING_SETUP.md).
  A photo compared with a written description scores lower than a photo compared with a photo.
*/
export const SIMILAR_FROM = 0.55;
export const VERY_SIMILAR_FROM = 0.75;

export type MatchBand = 'very-similar' | 'similar';

export function bandFor(similarity: number): MatchBand | null {
  if (similarity >= VERY_SIMILAR_FROM) return 'very-similar';
  if (similarity >= SIMILAR_FROM) return 'similar';
  return null;
}

export const BAND_LABELS: Record<MatchBand, string> = {
  'very-similar': 'Very similar',
  similar: 'Similar',
};

export function hasVisibleMatches(matches: { similarity: number }[]): boolean {
  return matches.some((match) => bandFor(match.similarity) !== null);
}
