import type { CategorySlug } from '../types/category';
import type { ListedReport, ReportStatus, ReportType } from '../types/report';
import { signPaths } from './imageService';
import { supabase } from './supabaseClient';

type Row = {
  id: string;
  reporter_id: string;
  type: ReportType;
  title: string;
  location: string;
  occurred_on: string;
  status: ReportStatus;
  is_hidden: boolean;
  categories: { slug: CategorySlug } | null;
};

/** Card data for the given reports, in the same order as the ids. Reports the person cannot see are skipped. */
export async function loadListedReports(ids: string[]): Promise<ListedReport[]> {
  if (!supabase || ids.length === 0) return [];

  const { data } = await supabase
    .from('reports')
    .select('id, reporter_id, type, title, location, occurred_on, status, is_hidden, categories(slug)')
    .in('id', ids);
  const rows = new Map(((data ?? []) as unknown as Row[]).map((row) => [row.id, row]));

  const photoByReport = new Map<string, string>();
  const { data: photos } = await supabase.from('item_images').select('report_id, storage_path').in('report_id', ids).eq('is_primary', true);
  const list = (photos ?? []) as { report_id: string; storage_path: string }[];
  const urls = await signPaths(list.map((photo) => photo.storage_path));
  for (const photo of list) {
    const url = urls.get(photo.storage_path);
    if (url) photoByReport.set(photo.report_id, url);
  }

  const result: ListedReport[] = [];
  for (const id of ids) {
    const row = rows.get(id);
    if (!row) continue;
    result.push({
      id: row.id,
      reporterId: row.reporter_id,
      type: row.type,
      title: row.title,
      categorySlug: row.categories?.slug ?? 'others',
      location: row.location,
      occurredOn: row.occurred_on,
      status: row.status,
      isHidden: row.is_hidden,
      imageUrl: photoByReport.get(row.id),
    });
  }
  return result;
}
