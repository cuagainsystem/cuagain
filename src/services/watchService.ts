import type { ListedReport, ReportStatus, ReportType } from '../types/report';
import type { CategorySlug } from '../types/category';
import { signPaths } from './imageService';
import { failure, GENERIC_FAILURE, NOT_CONFIGURED, success, type Result } from './result';
import { supabase } from './supabaseClient';

/** Has the signed-in user saved this report? */
export async function isSaved(reportId: string): Promise<Result<boolean>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase.from('watchlist').select('id').eq('report_id', reportId).limit(1);
    if (error) return failure('Could not check your saved items.');
    return success((data ?? []).length > 0);
  } catch {
    return GENERIC_FAILURE;
  }
}

export async function setSaved(reportId: string, userId: string, saved: boolean): Promise<Result<null>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    if (saved) {
      const { error } = await supabase.from('watchlist').insert({ user_id: userId, report_id: reportId });
      // 23505 means it was already saved, which is what the person wanted.
      if (error && error.code !== '23505') {
        return failure(error.code === '42501' ? 'This report cannot be saved right now.' : 'Could not save this report. Please try again.');
      }
    } else {
      const { error } = await supabase.from('watchlist').delete().eq('report_id', reportId).eq('user_id', userId);
      if (error) return failure('Could not remove this report. Please try again.');
    }
    return success(null);
  } catch {
    return GENERIC_FAILURE;
  }
}

type SavedRow = {
  created_at: string;
  reports: {
    id: string;
    reporter_id: string;
    type: ReportType;
    title: string;
    location: string;
    occurred_on: string;
    status: ReportStatus;
    is_hidden: boolean;
    categories: { slug: CategorySlug } | null;
  } | null;
};

/** The reports the user saved, newest save first. Reports that are no longer visible simply do not appear. */
export async function listSaved(): Promise<Result<ListedReport[]>> {
  if (!supabase) return NOT_CONFIGURED;
  try {
    const { data, error } = await supabase
      .from('watchlist')
      .select('created_at, reports(id, reporter_id, type, title, location, occurred_on, status, is_hidden, categories(slug))')
      .not('report_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return failure('Could not load your saved items. Please try again.');

    const rows = ((data ?? []) as unknown as SavedRow[]).filter((row) => row.reports !== null);
    const ids = rows.map((row) => row.reports!.id);

    const photoByReport = new Map<string, string>();
    if (ids.length > 0) {
      const { data: photos } = await supabase.from('item_images').select('report_id, storage_path').in('report_id', ids).eq('is_primary', true);
      const list = (photos ?? []) as { report_id: string; storage_path: string }[];
      const urls = await signPaths(list.map((photo) => photo.storage_path));
      for (const photo of list) {
        const url = urls.get(photo.storage_path);
        if (url) photoByReport.set(photo.report_id, url);
      }
    }

    return success(
      rows.map((row) => {
        const report = row.reports!;
        return {
          id: report.id,
          reporterId: report.reporter_id,
          type: report.type,
          title: report.title,
          categorySlug: report.categories?.slug ?? 'others',
          location: report.location,
          occurredOn: report.occurred_on,
          status: report.status,
          isHidden: report.is_hidden,
          imageUrl: photoByReport.get(report.id),
        };
      }),
    );
  } catch {
    return GENERIC_FAILURE;
  }
}
