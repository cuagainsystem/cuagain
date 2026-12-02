import { embedderUrl } from '../config/env';
import { ImageError, prepareImage, validateImageFile } from '../utils/imagePrep';
import type { CategorySlug } from '../types/category';
import type { DetectedObject, MatchLevel, PhotoSearchOutcome, RejectionReason, ReportMatch } from '../types/match';
import { ITEM_CATEGORIES } from '../utils/categories';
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

type MatchRow = {
  report_id: string;
  similarity: number;
  percent: number;
  level: MatchLevel;
  same_category: boolean;
  category_slug: CategorySlug;
  compared_as: 'image' | 'text' | 'cross';
  accepted: boolean;
  reason: RejectionReason | null;
};

async function toMatches(rows: MatchRow[]): Promise<ReportMatch[]> {
  const cards = await loadListedReports(rows.map((row) => row.report_id));
  const byId = new Map(cards.map((card) => [card.id, card]));
  return rows.flatMap((row) => {
    const report = byId.get(row.report_id);
    if (!report) return [];
    return [
      {
        report,
        similarity: row.similarity,
        percent: row.percent,
        level: row.level,
        sameCategory: row.same_category,
        categorySlug: row.category_slug,
        comparedAs: row.compared_as,
        accepted: row.accepted,
        reason: row.reason,
      },
    ];
  });
}

/** Open reports of the other type that look like one of the person's own reports, best first. */
export async function getSimilarReports(reportId: string): Promise<Result<ReportMatch[]>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.rpc('find_similar_reports', { p_report_id: reportId, p_limit: 8 });
    if (error) return friendlyError(error, 'Could not load possible matches. Please try again.');
    return success(await toMatches((data ?? []) as MatchRow[]));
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

/** Runs the category-aware search for numbers the Worker already made. Used again when the person changes the category. */
export async function searchWithEmbedding(embedding: number[], type: ReportType | null, category: CategorySlug | null): Promise<Result<ReportMatch[]>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.rpc('match_by_embedding', { p_embedding: embedding, p_type: type, p_limit: 12, p_category: category });
    if (error) return friendlyError(error, 'Could not search right now. Please try again.');
    return success(await toMatches((data ?? []) as MatchRow[]));
  } catch {
    return GENERIC_FAILURE;
  }
}

function readDetected(value: unknown): DetectedObject | null {
  if (typeof value !== 'object' || value === null) return null;
  const item = value as Record<string, unknown>;
  const category = typeof item.category === 'string' && item.category in ITEM_CATEGORIES ? (item.category as CategorySlug) : null;
  if (typeof item.label !== 'string') return null;
  return { label: item.label, category, score: Number(item.score) || 0, margin: Number(item.margin) || 0 };
}

/** "Search by photo": a photo from the person's own device against open reports. Nothing is saved. */
export async function searchByPhoto(file: File, type: ReportType | null, category?: CategorySlug | null): Promise<Result<PhotoSearchOutcome>> {
  if (!supabase) return NOT_CONFIGURED;
  const problem = validateImageFile(file);
  if (problem) return failure(problem);

  try {
    const prepared = await prepareImage(file);
    const embedded = await callEmbedder('/embed-image', { image: await toDataUri(prepared.blob) });
    if (!embedded.ok) return embedded;
    const vector = embedded.data.embedding;
    if (!Array.isArray(vector)) return failure(UNAVAILABLE);

    const detected = readDetected(embedded.data.detected);
    const usedCategory = category !== undefined ? category : (detected?.category ?? null);
    const matches = await searchWithEmbedding(vector as number[], type, usedCategory);
    if (!matches.ok) return matches;
    return success({ matches: matches.data, detected, usedCategory, embedding: vector as number[] });
  } catch (error) {
    return failure(error instanceof ImageError ? error.message : 'That photo could not be read. Try another one.');
  }
}
