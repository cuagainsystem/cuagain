import { embedderUrl } from '../config/env';
import { ImageError, prepareImage, validateImageFile } from '../utils/imagePrep';
import type { ReportMatch } from '../types/match';
import type { ReportType } from '../types/report';
import { friendlyError } from './dbError';
import { loadListedReports } from './reportCards';
import { failure, GENERIC_FAILURE, NOT_CONFIGURED, success, type Result } from './result';
import { supabase } from './supabaseClient';

/** False until the Cloudflare Worker address is set in .env.local. */
export const matchingEnabled: boolean = Boolean(embedderUrl);

const UNAVAILABLE = 'Photo matching is not available right now. Please try again later.';

async function callEmbedder(path: string, body: unknown): Promise<Result<Record<string, unknown>>> {
  if (!supabase) return NOT_CONFIGURED;
  if (!matchingEnabled) return failure('Photo matching is not switched on yet.');
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return failure('Please sign in again.');

    const response = await fetch(`${embedderUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) return failure(typeof payload.message === 'string' ? payload.message : UNAVAILABLE);
    return success(payload);
  } catch {
    return failure(UNAVAILABLE);
  }
}

/**
 * Prepares a report for matching (from its photo, or its words). Safe to call again: it simply refreshes.
 * A failure never affects the report itself, so callers may ignore the result.
 */
export async function indexReport(reportId: string): Promise<Result<null>> {
  const outcome = await callEmbedder('/embed-report', { report_id: reportId });
  return outcome.ok ? success(null) : outcome;
}

type SimilarRow = { report_id: string; similarity: number; same_category: boolean };

/** Open reports of the other type that look like one of the person's own reports, closest first. */
export async function getSimilarReports(reportId: string): Promise<Result<ReportMatch[]>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.rpc('find_similar_reports', { p_report_id: reportId, p_limit: 8 });
    if (error) return friendlyError(error, 'Could not load possible matches. Please try again.');
    const rows = (data ?? []) as SimilarRow[];
    const cards = await loadListedReports(rows.map((row) => row.report_id));
    const byId = new Map(cards.map((card) => [card.id, card]));
    return success(rows.flatMap((row) => (byId.has(row.report_id) ? [{ report: byId.get(row.report_id)!, similarity: row.similarity }] : [])));
  } catch {
    return GENERIC_FAILURE;
  }
}

function toDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** "Search by photo": a photo from the person's own device against open reports. Nothing is saved. */
export async function searchByPhoto(file: File, type: ReportType | null): Promise<Result<ReportMatch[]>> {
  if (!supabase) return NOT_CONFIGURED;
  const problem = validateImageFile(file);
  if (problem) return failure(problem);

  try {
    const prepared = await prepareImage(file);
    const embedded = await callEmbedder('/embed-image', { image: await toDataUri(prepared.blob) });
    if (!embedded.ok) return embedded;
    const vector = embedded.data.embedding;
    if (!Array.isArray(vector)) return failure(UNAVAILABLE);

    const { data, error } = await supabase.rpc('match_by_embedding', { p_embedding: vector, p_type: type, p_limit: 12 });
    if (error) return friendlyError(error, 'Could not search right now. Please try again.');
    const rows = (data ?? []) as { report_id: string; similarity: number }[];
    const cards = await loadListedReports(rows.map((row) => row.report_id));
    const byId = new Map(cards.map((card) => [card.id, card]));
    return success(rows.flatMap((row) => (byId.has(row.report_id) ? [{ report: byId.get(row.report_id)!, similarity: row.similarity }] : [])));
  } catch (error) {
    return failure(error instanceof ImageError ? error.message : 'That photo could not be read. Try another one.');
  }
}
