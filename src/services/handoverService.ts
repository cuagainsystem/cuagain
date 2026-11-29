import type { HandoverLookup } from '../types/handover';
import { friendlyError } from './dbError';
import { GENERIC_FAILURE, NOT_CONFIGURED, success, type Result } from './result';
import { supabase } from './supabaseClient';

/** The claimant's own code for an approved claim. */
export async function getMyHandoverCode(claimId: string): Promise<Result<string>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.rpc('get_my_handover_code', { p_claim_id: claimId });
    if (error || typeof data !== 'string') return friendlyError(error ?? {}, 'Could not prepare your handover code. Please try again.');
    return success(data);
  } catch {
    return GENERIC_FAILURE;
  }
}

type LookupJson = {
  claim_id: string;
  claim_status: string;
  already_used: boolean;
  is_own_claim: boolean;
  report_id: string;
  item_title: string;
  item_location: string;
  claimant_username: string;
  claimant_type: string;
};

export async function lookupHandover(code: string): Promise<Result<HandoverLookup>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.rpc('admin_lookup_handover', { p_code: code });
    if (error || !data) return friendlyError(error ?? {}, 'Could not look up this code. Please try again.');
    const row = data as unknown as LookupJson;
    return success({
      claimId: row.claim_id,
      claimStatus: row.claim_status,
      alreadyUsed: row.already_used,
      isOwnClaim: row.is_own_claim,
      reportId: row.report_id,
      itemTitle: row.item_title,
      itemLocation: row.item_location,
      claimantUsername: row.claimant_username,
      claimantType: row.claimant_type,
    });
  } catch {
    return GENERIC_FAILURE;
  }
}

export async function confirmHandover(code: string): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { error } = await supabase.rpc('admin_confirm_handover', { p_code: code });
    if (error) return friendlyError(error, 'Could not confirm the handover. Please try again.');
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}
