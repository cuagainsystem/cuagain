import { ADMIN_PAGE_SIZE, type PagedResult } from '../types/admin';
import type { FeedbackEntry, FeedbackIssue, FeedbackSummary, MyFeedback } from '../types/feedback';
import { friendlyError } from './dbError';
import { failure, GENERIC_FAILURE, NOT_CONFIGURED, success, type Result } from './result';
import { supabase } from './supabaseClient';

/** The owner's feedback for a claim, or null if they have not given any yet. */
export async function getMyFeedback(claimId: string): Promise<Result<MyFeedback | null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.from('feedback').select('rating, issue, comment').eq('claim_id', claimId).maybeSingle();
    if (error) return failure('Could not load your feedback.');
    if (!data) return success(null);
    return success({ rating: data.rating, issue: data.issue as FeedbackIssue | null, comment: data.comment });
  } catch {
    return GENERIC_FAILURE;
  }
}

export type FeedbackInput = { claimId: string; userId: string; rating: number; issue: FeedbackIssue | null; comment: string };

export async function submitFeedback(input: FeedbackInput): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { error } = await supabase.from('feedback').insert({
      claim_id: input.claimId,
      user_id: input.userId,
      rating: input.rating,
      issue: input.issue,
      comment: input.comment.trim() || null,
    });
    if (error) {
      if (error.code === '23505') return failure('You already sent feedback for this claim. Thank you.');
      return friendlyError(error, 'Could not send your feedback. Please try again.');
    }
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}

type SummaryJson = { total: number; average: number | string | null; by_rating: Record<string, number>; by_issue: Record<string, number> };

export async function getFeedbackSummary(): Promise<Result<FeedbackSummary>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.rpc('admin_feedback_summary');
    if (error || !data) return friendlyError(error ?? {}, 'Could not load the feedback summary.');
    const row = data as unknown as SummaryJson;
    return success({
      total: Number(row.total),
      average: row.average === null ? null : Number(row.average),
      byRating: row.by_rating ?? {},
      byIssue: row.by_issue ?? {},
    });
  } catch {
    return GENERIC_FAILURE;
  }
}

type EntryRow = {
  id: string;
  claim_id: string;
  rating: number;
  issue: FeedbackIssue | null;
  comment: string | null;
  created_at: string;
  user: { username: string } | null;
};

export async function listFeedback(lowOnly: boolean, page: number): Promise<Result<PagedResult<FeedbackEntry>>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    let query = supabase
      .from('feedback')
      .select('id, claim_id, rating, issue, comment, created_at, user:profiles!feedback_user_id_fkey(username)', { count: 'exact' });
    if (lowOnly) query = query.lte('rating', 2);
    const from = (page - 1) * ADMIN_PAGE_SIZE;
    const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, from + ADMIN_PAGE_SIZE - 1);
    if (error) return failure('Could not load the feedback. Please try again.');
    return success({
      total: count ?? 0,
      items: (data as unknown as EntryRow[]).map((row) => ({
        id: row.id,
        claimId: row.claim_id,
        rating: row.rating,
        issue: row.issue,
        comment: row.comment,
        userName: row.user?.username ?? null,
        createdAt: row.created_at,
      })),
    });
  } catch {
    return GENERIC_FAILURE;
  }
}
