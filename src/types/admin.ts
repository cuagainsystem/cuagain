import type { AppRole, AccountStatus, ProfileUserType } from './database';
import type { ReportStatus, ReportType } from './report';

export type DashboardStats = {
  totalUsers: number;
  suspendedUsers: number;
  totalReports: number;
  lostReports: number;
  foundReports: number;
  recoveredItems: number;
  pendingClaims: number;
  claimsToReview: number;
  foundThisMonth: number;
  unclaimedOver5Days: number;
  openAbuseReports: number;
  openErrors: number;
  emailsFailed: number;
  emailsPending: number;
};

export type WeekPoint = { weekStart: string; lost: number; found: number; recovered: number };

export type Analytics = {
  weeks: WeekPoint[];
  categories: { label: string; count: number }[];
  claimsByStatus: Record<string, number>;
  recovery: { completed: number; averageHours: number | null };
};

export type AdminUser = {
  id: string;
  username: string;
  userType: ProfileUserType;
  role: AppRole;
  status: AccountStatus;
  studentId: string;
  email: string;
  createdAt: string;
  reportCount: number;
  claimCount: number;
};

export type UserFilters = { search: string; userType: '' | ProfileUserType; status: '' | AccountStatus };

export type AdminReport = {
  id: string;
  title: string;
  type: ReportType;
  status: ReportStatus;
  isHidden: boolean;
  moderationNote: string | null;
  reporterName: string;
  categoryLabel: string;
  createdAt: string;
};

export type ReportFilters = {
  search: string;
  type: '' | ReportType;
  status: '' | ReportStatus;
  visibility: '' | 'visible' | 'hidden';
};

export type LogCategory = 'user' | 'report' | 'claim' | 'communication' | 'administrator' | 'security' | 'system';

export const LOG_CATEGORIES: { value: LogCategory; label: string }[] = [
  { value: 'user', label: 'User' },
  { value: 'report', label: 'Report' },
  { value: 'claim', label: 'Claim' },
  { value: 'communication', label: 'Communication' },
  { value: 'administrator', label: 'Administrator' },
  { value: 'security', label: 'Security' },
  { value: 'system', label: 'System' },
];

export type ActivityEntry = {
  id: string;
  category: LogCategory;
  action: string;
  actorName: string | null;
  targetType: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type ErrorSeverity = 'info' | 'warning' | 'error' | 'critical';
export type ErrorResolution = 'open' | 'investigating' | 'resolved' | 'ignored';

export type ErrorEntry = {
  id: string;
  severity: ErrorSeverity;
  source: string;
  message: string;
  code: string | null;
  path: string | null;
  count: number;
  resolution: ErrorResolution;
  createdAt: string;
  resolvedAt: string | null;
};

export type ErrorFilters = { resolution: '' | 'active' | ErrorResolution; severity: '' | ErrorSeverity };

export type PagedResult<T> = { items: T[]; total: number };

export const ADMIN_PAGE_SIZE = 20;
