import type { ClaimStatus } from '../types/claim';

/** The filter chips on Your claims. Each one gathers one or more statuses. */
export type ClaimFilter = 'all' | 'pending' | 'under_review' | 'ready' | 'rejected' | 'completed' | 'cancelled';

export const CLAIM_FILTERS: { value: ClaimFilter; label: string; statuses: readonly ClaimStatus[] | null }[] = [
  { value: 'all', label: 'All', statuses: null },
  { value: 'pending', label: 'Pending', statuses: ['pending'] },
  { value: 'under_review', label: 'Under review', statuses: ['under_review', 'more_info_required'] },
  { value: 'ready', label: 'Ready for handover', statuses: ['approved'] },
  { value: 'rejected', label: 'Rejected', statuses: ['rejected'] },
  { value: 'completed', label: 'Completed', statuses: ['completed'] },
  { value: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
];

/** Where ownership checking stands, in plain words. */
export const VERIFICATION_TEXT: Record<ClaimStatus, string> = {
  pending: 'Waiting for the office to start checking your proof.',
  under_review: 'The office is checking your proof of ownership.',
  more_info_required: 'The office needs more information from you.',
  approved: 'Ownership verified. Show your handover QR code at the office.',
  rejected: 'Ownership could not be verified.',
  completed: 'Verified and handed over to you.',
  cancelled: 'You cancelled this claim.',
};

export function matchesFilter(status: ClaimStatus, filter: ClaimFilter): boolean {
  const entry = CLAIM_FILTERS.find((item) => item.value === filter);
  return !entry?.statuses || entry.statuses.includes(status);
}
