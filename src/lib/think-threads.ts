import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

export type ThreadView = "active" | "archive" | "trash";

export interface Thread {
  id: string;
  title: string;
  color_accent: string;
  entries: Array<{
    text: string;
    created_at: string;
    starred?: boolean;
    /** Set when this entry is the task the thread led to, not a thought. */
    task_id?: string;
  }>;
  stale_prompt: string | null;
  /** When "Worth another look" was last answered with "Not now". */
  stale_prompt_at?: string | null;
  last_updated: string;
  created_at?: string;
  status: string;
  is_pinned: boolean;
}

const STATUS_BY_VIEW: Record<ThreadView, string> = {
  active: "active",
  archive: "archived",
  trash: "deleted",
};

export function threadsQueryKey(view: ThreadView) {
  // Under ["threads"], which useRealtime invalidates on any threads change.
  return ["threads", view] as const;
}

/**
 * The Think list for one view. Shared by the server page (streamed first
 * load) and the client query. Whole rows, because opening a thread hands the
 * row to the detail page as its prefetched copy.
 */
export async function fetchThreads(
  supabase: SupabaseClient<Database>,
  userId: string,
  view: ThreadView,
): Promise<Thread[]> {
  // INFRA-18: explicit user_id filter for planner index usage.
  const { data, error } = await supabase
    .from("threads")
    .select("*")
    .eq("user_id", userId)
    .eq("status", STATUS_BY_VIEW[view])
    .order("is_pinned", { ascending: false })
    .order("last_updated", { ascending: false });
  if (error) throw error;
  return (data as unknown as Thread[]) ?? [];
}

/** One thread, kept next to the lists so the same changes refresh it. */
export const threadQueryKey = (id: string) => ["threads", "one", id] as const;

/** One thread by id, or null when there's no such thread. */
export async function fetchThread(
  supabase: SupabaseClient<Database>,
  id: string,
): Promise<Thread | null> {
  const { data, error } = await supabase
    .from("threads")
    .select("*")
    .eq("id", id)
    .single();
  // No row, or an address that isn't an id at all.
  if (error?.code === "PGRST116" || error?.code === "22P02") return null;
  if (error) throw error;
  return data as unknown as Thread | null;
}

export type ThreadEntry = Thread["entries"][number];

export interface ThreadSearchHit {
  id: string;
  title: string;
  /** The newest entry that matched, or null when only the title did. */
  snippet: string | null;
}

/**
 * Threads whose title or any entry matches (search_threads). Entries are a
 * jsonb[], which a PostgREST filter can't search, so global search used to
 * match titles only.
 */
export async function searchThreads(
  supabase: SupabaseClient<Database>,
  query: string,
  limit = 5,
): Promise<ThreadSearchHit[]> {
  const { data, error } = await supabase.rpc("search_threads", {
    p_query: query,
    p_limit: limit,
  });
  if (error) throw error;
  return ((data ?? []) as ThreadSearchHit[]).map((hit) => ({
    id: hit.id,
    title: hit.title,
    snippet: hit.snippet ?? null,
  }));
}

/**
 * The part of `text` around the first match of `query`, at most about
 * `max` characters, with an ellipsis where it was cut.
 */
export function snippetAround(text: string, query: string, max = 80): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const at = flat.toLowerCase().indexOf(query.trim().toLowerCase());
  const start = Math.max(
    0,
    Math.min(at < 0 ? 0 : at - Math.floor(max / 3), flat.length - max),
  );
  const end = Math.min(flat.length, start + max);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`;
}

/**
 * Adds an entry on the server (append_thread_entry), so an entry added
 * meanwhile on another device isn't overwritten: the array used to be
 * rebuilt from this page's copy and written whole. Returns what's stored.
 */
export async function appendThreadEntry(
  supabase: SupabaseClient<Database>,
  threadId: string,
  entry: ThreadEntry,
): Promise<ThreadEntry[]> {
  const { data, error } = await supabase.rpc("append_thread_entry", {
    p_thread_id: threadId,
    p_entry: entry,
  });
  if (error) throw error;
  return (data as unknown as ThreadEntry[]) ?? [];
}

/**
 * Removes the entry with this created_at (remove_thread_entry). Deleting by
 * position removed a different entry once the list had changed.
 */
export async function removeThreadEntry(
  supabase: SupabaseClient<Database>,
  threadId: string,
  createdAt: string,
): Promise<ThreadEntry[]> {
  const { data, error } = await supabase.rpc("remove_thread_entry", {
    p_thread_id: threadId,
    p_created_at: createdAt,
  });
  if (error) throw error;
  return (data as unknown as ThreadEntry[]) ?? [];
}

const UNTITLED = "Untitled Thread";
export const isUntitled = (title: string) => title.startsWith(UNTITLED);

/**
 * Starts an empty thread and returns its id. Titles are unique per person
 * (idx_threads_user_title_unique), so a second untitled one gets a number:
 * it used to fail with "Failed to create thread".
 */
export async function createThread(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<string> {
  for (let n = 1; ; n++) {
    const { data, error } = await supabase
      .from("threads")
      .insert({
        user_id: userId,
        title: n === 1 ? UNTITLED : `${UNTITLED} ${n}`,
        color_accent: "#e3875f",
        is_pinned: false,
      })
      .select("id")
      .single();
    if (data) return data.id;
    if (error?.code !== "23505" || n >= 50) throw error;
  }
}

/**
 * Adds a line to a day's note, starting the note if it's the day's first.
 * Returns the note's id.
 */
export async function addToDailyNote(
  supabase: SupabaseClient<Database>,
  userId: string,
  title: string,
  text: string,
): Promise<string> {
  const find = () =>
    supabase
      .from("threads")
      .select("id")
      .eq("user_id", userId)
      .eq("title", title)
      .neq("status", "deleted")
      .limit(1);
  const found = await find();
  if (found.error) throw found.error;
  let id = found.data?.[0]?.id;
  if (!id) {
    const { data, error } = await supabase
      .from("threads")
      .insert({
        user_id: userId,
        title,
        color_accent: "#E5B41E",
        is_pinned: false,
      })
      .select("id")
      .single();
    // Another device started it in between.
    const started =
      data?.id ??
      (error?.code === "23505" ? (await find()).data?.[0]?.id : undefined);
    if (!started) throw error ?? new Error("Couldn't start today's note");
    id = started;
  }
  await appendThreadEntry(supabase, id, {
    text,
    created_at: new Date().toISOString(),
  });
  return id;
}
