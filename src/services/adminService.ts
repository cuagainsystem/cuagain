import type {
  ActivityEntry,
  AdminReport,
  AdminUser,
  Analytics,
  DashboardStats,
  ErrorEntry,
  ErrorFilters,
  ErrorResolution,
  LogCategory,
  PagedResult,
  ReportFilters,
  UserFilters,
} from '../types/admin';
import { ADMIN_PAGE_SIZE } from '../types/admin';
import type { AccountStatus, AppRole } from '../types/database';
import type { ReportStatus } from '../types/report';
import { friendlyError } from './dbError';
import { GENERIC_FAILURE, NOT_CONFIGURED, success, type Result } from './result';
import { supabase } from './supabaseClient';

const num = (value: unknown): number => (typeof value === 'number' ? value : Number(value ?? 0)) || 0;

export async function getDashboardStats(): Promise<Result<DashboardStats>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.rpc('admin_dashboard_stats');
    if (error || !data) return GENERIC_FAILURE;
    const d = data as Record<string, unknown>;
    return success({
      totalUsers: num(d.total_users),
      suspendedUsers: num(d.suspended_users),
      totalReports: num(d.total_reports),
      lostReports: num(d.lost_reports),
      foundReports: num(d.found_reports),
      recoveredItems: num(d.recovered_items),
      pendingClaims: num(d.pending_claims),
      claimsToReview: num(d.claims_to_review),
      foundThisMonth: num(d.found_this_month),
      unclaimedOver5Days: num(d.unclaimed_over_5_days),
      openAbuseReports: num(d.open_abuse_reports),
      openErrors: num(d.open_errors),
      emailsFailed: num(d.emails_failed),
      emailsPending: num(d.emails_pending),
    });
  } catch {
    return GENERIC_FAILURE;
  }
}

export async function getAnalytics(weeks = 8): Promise<Result<Analytics>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.rpc('admin_analytics', { p_weeks: weeks });
    if (error || !data) return GENERIC_FAILURE;
    const d = data as {
      weeks: { week_start: string; lost: number; found: number; recovered: number }[];
      categories: { label: string; count: number }[];
      claims_by_status: Record<string, number>;
      recovery: { completed: number; average_hours: number | null };
    };
    return success({
      weeks: d.weeks.map((w) => ({ weekStart: w.week_start, lost: num(w.lost), found: num(w.found), recovered: num(w.recovered) })),
      categories: d.categories.map((c) => ({ label: c.label, count: num(c.count) })),
      claimsByStatus: d.claims_by_status ?? {},
      recovery: { completed: num(d.recovery?.completed), averageHours: d.recovery?.average_hours == null ? null : num(d.recovery.average_hours) },
    });
  } catch {
    return GENERIC_FAILURE;
  }
}

// ---------- Users ----------

type UserRow = {
  id: string;
  username: string;
  user_type: AdminUser['userType'];
  role: AppRole;
  status: AccountStatus;
  student_id: string;
  email: string;
  created_at: string;
  report_count: number;
  claim_count: number;
  total_count: number;
};

export async function listUsers(filters: UserFilters, page: number): Promise<Result<PagedResult<AdminUser>>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.rpc('admin_list_users', {
      p_search: filters.search.trim() || null,
      p_user_type: filters.userType || null,
      p_status: filters.status || null,
      p_limit: ADMIN_PAGE_SIZE,
      p_offset: (page - 1) * ADMIN_PAGE_SIZE,
    });
    if (error) return friendlyError(error, 'Could not load accounts. Please try again.');
    const rows = (data ?? []) as UserRow[];
    return success({
      total: rows.length > 0 ? num(rows[0].total_count) : 0,
      items: rows.map((r) => ({
        id: r.id,
        username: r.username,
        userType: r.user_type,
        role: r.role,
        status: r.status,
        studentId: r.student_id,
        email: r.email,
        createdAt: r.created_at,
        reportCount: num(r.report_count),
        claimCount: num(r.claim_count),
      })),
    });
  } catch {
    return GENERIC_FAILURE;
  }
}

export async function setAccountStatus(userId: string, status: AccountStatus): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { error } = await supabase.rpc('set_account_status', { target_user: userId, new_status: status });
    if (error) return friendlyError(error, 'Could not change the account. Please try again.');
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}

export async function setUserRole(userId: string, role: AppRole): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { error } = await supabase.rpc('set_user_role', { target_user: userId, new_role: role });
    if (error) return friendlyError(error, 'Could not change the role. Please try again.');
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}

// ---------- Reports ----------

type ReportRow = {
  id: string;
  title: string;
  type: AdminReport['type'];
  status: ReportStatus;
  is_hidden: boolean;
  moderation_note: string | null;
  created_at: string;
  reporter: { username: string } | null;
  categories: { label: string } | null;
};

const REPORT_COLUMNS =
  'id, title, type, status, is_hidden, moderation_note, created_at, reporter:profiles!reports_reporter_id_fkey(username), categories(label)';

function toAdminReport(r: ReportRow): AdminReport {
  return {
    id: r.id,
    title: r.title,
    type: r.type,
    status: r.status,
    isHidden: r.is_hidden,
    moderationNote: r.moderation_note,
    reporterName: r.reporter?.username ?? 'A user',
    categoryLabel: r.categories?.label ?? '',
    createdAt: r.created_at,
  };
}

/** Escapes characters that mean something in a LIKE pattern, so searching for "%" finds a percent sign. */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_,()]/g, (c) => (c === ',' || c === '(' || c === ')' ? ' ' : `\\${c}`))}%`;
}

export async function listAdminReports(filters: ReportFilters, page: number): Promise<Result<PagedResult<AdminReport>>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    let query = supabase.from('reports').select(REPORT_COLUMNS, { count: 'exact' });
    if (filters.search.trim()) query = query.ilike('title', likePattern(filters.search.trim()));
    if (filters.type) query = query.eq('type', filters.type);
    if (filters.status) query = query.eq('status', filters.status);
    if (filters.visibility) query = query.eq('is_hidden', filters.visibility === 'hidden');
    const from = (page - 1) * ADMIN_PAGE_SIZE;
    const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, from + ADMIN_PAGE_SIZE - 1);
    if (error) return GENERIC_FAILURE;
    return success({ items: (data as unknown as ReportRow[]).map(toAdminReport), total: count ?? 0 });
  } catch {
    return GENERIC_FAILURE;
  }
}

/** Found reports that are still open, visible, older than five days and have no live claim. Oldest first. */
export async function listUnclaimedReports(): Promise<Result<PagedResult<AdminReport>>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const cutoff = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('reports')
      .select(REPORT_COLUMNS)
      .eq('type', 'found')
      .eq('status', 'open')
      .eq('is_hidden', false)
      .lt('created_at', cutoff)
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) return GENERIC_FAILURE;
    const rows = data as unknown as ReportRow[];
    if (rows.length === 0) return success({ items: [], total: 0 });

    const { data: live, error: liveError } = await supabase
      .from('claims')
      .select('report_id')
      .in('report_id', rows.map((r) => r.id))
      .in('status', ['pending', 'under_review', 'more_info_required', 'approved']);
    if (liveError) return GENERIC_FAILURE;
    const claimed = new Set((live ?? []).map((c) => c.report_id as string));
    const items = rows.filter((r) => !claimed.has(r.id)).map(toAdminReport);
    return success({ items, total: items.length });
  } catch {
    return GENERIC_FAILURE;
  }
}

export async function adminSetReportStatus(reportId: string, status: ReportStatus): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { error } = await supabase.rpc('admin_set_report_status', { p_report_id: reportId, p_status: status });
    if (error) return friendlyError(error, 'Could not change the status. Please try again.');
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}

export async function adminSetReportHidden(reportId: string, hidden: boolean, note: string): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { error } = await supabase.rpc('admin_set_report_hidden', { p_report_id: reportId, p_hidden: hidden, p_note: note.trim() || null });
    if (error) return friendlyError(error, 'Could not change the report. Please try again.');
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Accepts a plain id or a pasted address such as https://site/reports/<id>. */
export function extractReportId(text: string): string | null {
  return text.match(UUID)?.[0].toLowerCase() ?? null;
}

export async function adminMarkDuplicate(reportId: string, originalText: string, note: string): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  const originalId = extractReportId(originalText);
  if (!originalId) return { ok: false, message: 'Paste the address or the id of the original report.' };
  try {
    const { error } = await supabase.rpc('admin_mark_duplicate', { p_report_id: reportId, p_original_id: originalId, p_note: note.trim() || null });
    if (error) return friendlyError(error, 'Could not mark the duplicate. Please try again.');
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}

// ---------- Activity log ----------

type ActivityRow = {
  id: string;
  category: LogCategory;
  action: string;
  target_type: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  actor: { username: string } | null;
};

export async function listActivity(category: '' | LogCategory, page: number): Promise<Result<PagedResult<ActivityEntry>>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    let query = supabase
      .from('activity_logs')
      .select('id, category, action, target_type, metadata, created_at, actor:profiles!activity_logs_actor_id_fkey(username)', { count: 'exact' });
    if (category) query = query.eq('category', category);
    const from = (page - 1) * ADMIN_PAGE_SIZE;
    const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, from + ADMIN_PAGE_SIZE - 1);
    if (error) return GENERIC_FAILURE;
    return success({
      total: count ?? 0,
      items: (data as unknown as ActivityRow[]).map((r) => ({
        id: r.id,
        category: r.category,
        action: r.action,
        actorName: r.actor?.username ?? null,
        targetType: r.target_type,
        metadata: r.metadata ?? {},
        createdAt: r.created_at,
      })),
    });
  } catch {
    return GENERIC_FAILURE;
  }
}

// ---------- Error log ----------

type ErrorRow = {
  id: string;
  severity: ErrorEntry['severity'];
  source: string;
  message: string;
  context: Record<string, unknown> | null;
  resolution: ErrorResolution;
  created_at: string;
  resolved_at: string | null;
};

export async function listErrors(filters: ErrorFilters, page: number): Promise<Result<PagedResult<ErrorEntry>>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    let query = supabase.from('error_logs').select('id, severity, source, message, context, resolution, created_at, resolved_at', { count: 'exact' });
    if (filters.resolution === 'active') query = query.in('resolution', ['open', 'investigating']);
    else if (filters.resolution) query = query.eq('resolution', filters.resolution);
    if (filters.severity) query = query.eq('severity', filters.severity);
    const from = (page - 1) * ADMIN_PAGE_SIZE;
    const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, from + ADMIN_PAGE_SIZE - 1);
    if (error) return GENERIC_FAILURE;
    return success({
      total: count ?? 0,
      items: (data as unknown as ErrorRow[]).map((r) => ({
        id: r.id,
        severity: r.severity,
        source: r.source,
        message: r.message,
        code: typeof r.context?.code === 'string' ? r.context.code : null,
        path: typeof r.context?.path === 'string' ? r.context.path : null,
        count: num(r.context?.count) || 1,
        resolution: r.resolution,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at,
      })),
    });
  } catch {
    return GENERIC_FAILURE;
  }
}

export async function setErrorResolution(id: string, resolution: ErrorResolution): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { error } = await supabase.rpc('admin_set_error_resolution', { p_id: id, p_resolution: resolution });
    if (error) return friendlyError(error, 'Could not update the record. Please try again.');
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}
