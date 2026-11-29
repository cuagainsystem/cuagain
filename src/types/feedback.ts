export const FEEDBACK_ISSUES = [
  { value: 'slow_response', label: 'It took too long to get a reply' },
  { value: 'unclear_process', label: 'The steps were unclear' },
  { value: 'communication', label: 'Communication was difficult' },
  { value: 'item_condition', label: 'The item was not as expected' },
  { value: 'other', label: 'Something else' },
] as const;

export type FeedbackIssue = (typeof FEEDBACK_ISSUES)[number]['value'];

export const FEEDBACK_COMMENT_MAX = 1000;

export type MyFeedback = {
  rating: number;
  issue: FeedbackIssue | null;
  comment: string | null;
};

export type FeedbackSummary = {
  total: number;
  average: number | null;
  byRating: Record<string, number>;
  byIssue: Record<string, number>;
};

export type FeedbackEntry = {
  id: string;
  claimId: string;
  rating: number;
  issue: FeedbackIssue | null;
  comment: string | null;
  userName: string | null;
  createdAt: string;
};
