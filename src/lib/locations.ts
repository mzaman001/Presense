import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { ilikeContains } from "@/lib/utils";

export interface LocationItem {
  id: string;
  item_name: string;
  location_text: string;
  updated_at: string | null;
}

export function locationsQueryKey(search: string) {
  // Under ["locations"], which useRealtime invalidates on any change.
  return ["locations", search.trim()] as const;
}

/**
 * The Remember list, optionally filtered by a search term. Shared by the
 * server page (the unfiltered list, streamed) and the client query.
 */
export async function fetchLocations(
  supabase: SupabaseClient<Database>,
  userId: string,
  search: string,
): Promise<LocationItem[]> {
  // INFRA-18: explicit user_id filter for planner index usage.
  // BUG-08: trashed locations must not render in the list on any client.
  let query = supabase
    .from("locations")
    .select("id, item_name, location_text, updated_at")
    .eq("user_id", userId)
    .neq("status", "deleted")
    .order("updated_at", { ascending: false })
    .limit(200);
  if (search.trim()) {
    const term = ilikeContains(search.trim());
    query = query.or(`item_name.ilike.${term},location_text.ilike.${term}`);
  }
  const { data, error } = await query;
  // Previously `?? []` hid every failure behind the empty state.
  if (error) throw error;
  return data ?? [];
}

/**
 * The places used most, for one-tap filling: most things first, then the
 * latest. Long descriptions are left out, since they rarely fit a second thing.
 */
export function commonPlaces(items: LocationItem[], limit = 4): string[] {
  const places = new Map<string, { text: string; count: number }>();
  for (const { location_text } of items) {
    const text = location_text.trim();
    if (!text || text.length > 32) continue;
    const key = text.toLowerCase();
    const seen = places.get(key);
    if (seen) seen.count += 1;
    else places.set(key, { text, count: 1 });
  }
  // The list comes newest first and sort is stable, so ties keep that order.
  return [...places.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map((p) => p.text);
}
