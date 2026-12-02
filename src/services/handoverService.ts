import type { HandoverLookup, HandoverRecord } from '../types/handover';
import { ImageError, prepareImage, validateImageFile } from '../utils/imagePrep';
import { friendlyError } from './dbError';
import { signPaths } from './imageService';
import { failure, GENERIC_FAILURE, NOT_CONFIGURED, success, type Result } from './result';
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
  claimant_student_id: string;
  claim_submitted_at: string;
  confirmed_at: string | null;
  photo_path: string | null;
};

export const HANDOVER_BUCKET = 'handover-photos';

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
      claimantStudentId: row.claimant_student_id,
      claimSubmittedAt: row.claim_submitted_at,
      confirmedAt: row.confirmed_at,
      photoPath: row.photo_path,
    });
  } catch {
    return GENERIC_FAILURE;
  }
}

/** Uploads the handover photo into this claim's folder. The photo is cleaned and shrunk first. Returns its path. */
export async function uploadHandoverPhoto(claimId: string, file: File): Promise<Result<string>> {
  if (!supabase) return NOT_CONFIGURED;
  const problem = validateImageFile(file);
  if (problem) return failure(problem);
  try {
    const prepared = await prepareImage(file);
    const path = `${claimId}/${crypto.randomUUID()}.jpg`;
    const { error } = await supabase.storage.from(HANDOVER_BUCKET).upload(path, prepared.blob, { contentType: 'image/jpeg', upsert: false });
    if (error) return friendlyError(error, 'The photo could not be uploaded. Please try again.');
    return success(path);
  } catch (error) {
    return failure(error instanceof ImageError ? error.message : 'That photo could not be read. Try another one.');
  }
}

/** Removes a photo that was uploaded but never attached to a confirmed handover. Failure is harmless. */
export async function discardHandoverPhoto(path: string): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.storage.from(HANDOVER_BUCKET).remove([path]);
  } catch {
    /* a leftover file does no harm */
  }
}

export async function confirmHandover(code: string, photoPath: string): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { error } = await supabase.rpc('admin_confirm_handover', { p_code: code, p_photo_path: photoPath });
    if (error) return friendlyError(error, 'Could not confirm the handover. Please try again.');
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}

/** The record of a finished handover (the claimant and administrators may read it). Null when not handed over yet. */
export async function getHandoverRecord(claimId: string): Promise<Result<HandoverRecord | null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.rpc('get_handover_record', { p_claim_id: claimId });
    if (error) return friendlyError(error, 'Could not load the handover record.');
    const row = ((data ?? []) as { confirmed_at: string; photo_path: string | null; confirmed_by_name: string | null }[])[0];
    if (!row) return success(null);
    const urls = row.photo_path ? await signPaths([row.photo_path], HANDOVER_BUCKET) : new Map<string, string>();
    return success({ confirmedAt: row.confirmed_at, confirmedBy: row.confirmed_by_name, photoUrl: row.photo_path ? (urls.get(row.photo_path) ?? null) : null });
  } catch {
    return GENERIC_FAILURE;
  }
}
