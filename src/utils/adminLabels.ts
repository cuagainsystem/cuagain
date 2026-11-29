import type { BadgeTone } from '../types/ui';
import type { ErrorResolution, ErrorSeverity, LogCategory } from '../types/admin';
import type { AppRole } from '../types/database';

/** "claim_approved" becomes "Claim approved". Unknown actions still read sensibly. */
export function describeAction(action: string): string {
  const text = action.replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const ROLE_LABELS: Record<AppRole, string> = {
  student: 'Student',
  staff: 'Staff',
  teacher: 'Teacher',
  admin: 'Administrator',
  super_admin: 'Super admin',
};

export const SEVERITY_TONES: Record<ErrorSeverity, BadgeTone> = { info: 'neutral', warning: 'warning', error: 'primary', critical: 'primary' };
export const SEVERITY_LABELS: Record<ErrorSeverity, string> = { info: 'Info', warning: 'Warning', error: 'Error', critical: 'Critical' };

export const RESOLUTION_LABELS: Record<ErrorResolution, string> = {
  open: 'Open',
  investigating: 'Investigating',
  resolved: 'Resolved',
  ignored: 'Ignored',
};
export const RESOLUTION_TONES: Record<ErrorResolution, BadgeTone> = { open: 'warning', investigating: 'info', resolved: 'success', ignored: 'neutral' };

export const CATEGORY_TONES: Record<LogCategory, BadgeTone> = {
  user: 'neutral',
  report: 'info',
  claim: 'success',
  communication: 'neutral',
  administrator: 'primary',
  security: 'warning',
  system: 'neutral',
};

/** Hours become a friendly unit: hours below two days, otherwise days with one decimal. */
export function formatDuration(hours: number | null): string {
  if (hours === null) return 'No recoveries yet';
  if (hours < 48) return `${Math.round(hours * 10) / 10} hours`;
  return `${Math.round((hours / 24) * 10) / 10} days`;
}
