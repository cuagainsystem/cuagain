import type { CampusLocation } from '../types/campus';
import { failure, GENERIC_FAILURE, NOT_CONFIGURED, success, type Result } from './result';
import { supabase } from './supabaseClient';

let cached: CampusLocation[] | null = null;

/** The approved campus places, in display order. The list rarely changes, so it is kept after the first load. */
export async function listCampusLocations(): Promise<Result<CampusLocation[]>> {
  if (!supabase) return NOT_CONFIGURED;
  if (cached) return success(cached);

  try {
    const { data, error } = await supabase
      .from('campus_locations')
      .select('slug, name, area')
      .eq('is_active', true)
      .order('sort_order')
      .order('name');
    if (error) return failure('Could not load the campus places. Please try again.');
    cached = (data ?? []) as CampusLocation[];
    return success(cached);
  } catch {
    return GENERIC_FAILURE;
  }
}

/** Joins the chosen campus place and the exact spot into the one line stored on the report. */
export function composeLocation(placeName: string | null, detail: string): string {
  const spot = detail.trim();
  const line = placeName ? (spot ? `${placeName} — ${spot}` : placeName) : spot;
  return line.slice(0, 160);
}

/** The reverse, used when editing: the exact spot is whatever follows the place name. */
export function splitLocation(location: string, placeName: string | null): string {
  if (!placeName || !location.startsWith(placeName)) return location;
  return location.slice(placeName.length).replace(/^\s*—\s*/, '');
}
