import type { CategorySlug } from './category';
import type { ListedReport } from './report';

export type MatchLevel = 'very_high' | 'high' | 'possible' | 'low';
export type RejectionReason = 'different_category' | 'low_similarity';

export type ReportMatch = {
  report: ListedReport;
  /** Raw closeness of the two sets of numbers (about 0 to 1). Kept for testing, not shown to people. */
  similarity: number;
  /** 0 to 100, after the category rules and the calibration for this kind of comparison. */
  percent: number;
  level: MatchLevel;
  sameCategory: boolean;
  categorySlug: CategorySlug;
  /** What was compared: photo with photo, words with words, or a photo with words. */
  comparedAs: 'image' | 'text' | 'cross';
  /** False for the single closest item that was rejected, kept only so the person can see why. */
  accepted: boolean;
  reason: RejectionReason | null;
};

/** What the photo scanner thinks the object is. */
export type DetectedObject = {
  label: string;
  category: CategorySlug | null;
  score: number;
  margin: number;
};

export type PhotoSearchOutcome = {
  matches: ReportMatch[];
  detected: DetectedObject | null;
  /** The category the search actually used (detected, or chosen by the person). Null means unknown. */
  usedCategory: CategorySlug | null;
  /** Kept so the person can change the category without sending the photo again. */
  embedding: number[];
};
