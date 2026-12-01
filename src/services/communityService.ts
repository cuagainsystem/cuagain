import type { AbuseReportItem, AbuseKind, AbuseReason, CommunityMessage, ReviewAction } from '../types/communication';
import { friendlyError } from './dbError';
import { failure, GENERIC_FAILURE, NOT_CONFIGURED, success, type Result } from './result';
import { supabase } from './supabaseClient';

type Row = {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
  deleted_at: string | null;
  author: { username: string } | null;
};

export async function listCommunityMessages(): Promise<Result<CommunityMessage[]>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase
      .from('community_messages')
      .select('id, author_id, body, created_at, deleted_at, author:profiles!community_messages_author_id_fkey(username)')
      .eq('is_removed', false)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return GENERIC_FAILURE;
    const rows = (data ?? []) as unknown as Row[];
    return success(
      rows.reverse().map((r) => ({
        id: r.id,
        authorId: r.author_id,
        authorName: r.author?.username ?? 'A user',
        body: r.body,
        createdAt: r.created_at,
        deleted: r.deleted_at !== null,
      })),
    );
  } catch {
    return GENERIC_FAILURE;
  }
}

export async function postCommunityMessage(userId: string, body: string): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  const text = body.trim();
  if (!text) return failure('Write a message first.');
  try {
    const { error } = await supabase.from('community_messages').insert({ author_id: userId, body: text });
    if (error) return friendlyError(error, 'The message could not be sent. Please try again.');
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}

export async function removeCommunityMessage(messageId: string): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { error } = await supabase.rpc('admin_remove_community_message', { p_message_id: messageId });
    if (error) return friendlyError(error, 'Could not remove the message. Please try again.');
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}

// ---------- Reported messages (administrators) ----------

type ReportRow = {
  id: string;
  kind: AbuseKind;
  reason: AbuseReason;
  details: string | null;
  snapshot: string | null;
  status: AbuseReportItem['status'];
  handled_note: string | null;
  handled_at: string | null;
  created_at: string;
  reporter_username: string | null;
  target_username: string | null;
  target_email: string | null;
  target_account_status: string | null;
  target_report_count: number | null;
  message_state: AbuseReportItem['messageState'];
  message_sent_at: string | null;
};

/** `scope` picks reported messages or reported people; `handled` picks finished or still-active reports. */
export async function listReportedItems(scope: 'messages' | 'people', handled: boolean): Promise<Result<AbuseReportItem[]>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.rpc('admin_list_abuse_reports', { p_scope: scope, p_handled: handled });
    if (error) return friendlyError(error, 'We could not load the reports. Please try again.');
    return success(
      ((data ?? []) as ReportRow[]).map((r) => ({
        id: r.id,
        kind: r.kind,
        reason: r.reason,
        details: r.details,
        snapshot: r.snapshot,
        status: r.status,
        handledNote: r.handled_note,
        handledAt: r.handled_at,
        createdAt: r.created_at,
        reporterName: r.reporter_username ?? 'A user',
        targetName: r.target_username ?? 'A user',
        targetEmail: r.target_email ?? '',
        targetAccountStatus: r.target_account_status ?? 'active',
        targetReportCount: r.target_report_count ?? 1,
        messageState: r.message_state,
        messageSentAt: r.message_sent_at,
      })),
    );
  } catch {
    return GENERIC_FAILURE;
  }
}

export async function reviewAbuseReport(id: string, action: ReviewAction, note: string): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { error } = await supabase.rpc('admin_review_abuse_report', { p_report_id: id, p_action: action, p_note: note.trim() || null });
    if (error) return friendlyError(error, 'Could not save that. Please try again.');
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}

/** When the newest message from someone else was posted, for the "new messages" dot. Null when unknown. */
export async function getLatestCommunityActivity(userId: string): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('community_messages')
      .select('created_at')
      .eq('is_removed', false)
      .neq('author_id', userId)
      .order('created_at', { ascending: false })
      .limit(1);
    if (error) return null;
    return ((data ?? [])[0] as { created_at: string } | undefined)?.created_at ?? null;
  } catch {
    return null;
  }
}
