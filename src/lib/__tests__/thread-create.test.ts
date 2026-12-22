import { describe, expect, it, vi } from "vitest";
import { addToDailyNote, createThread } from "@/lib/think-threads";

type Result = { data: unknown; error: { code: string } | null };

/** A Supabase stand-in that answers each request with the next result. */
function fakeSupabase(results: Result[]) {
  const inserts: Record<string, unknown>[] = [];
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "neq", "limit", "single"])
    query[method] = () => query;
  query.insert = (row: Record<string, unknown>) => {
    inserts.push(row);
    return query;
  };
  query.then = (resolve: (r: Result) => unknown) => resolve(results.shift()!);
  const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
  return {
    client: { from: () => query, rpc } as unknown as Parameters<
      typeof createThread
    >[0],
    inserts,
    rpc,
  };
}
const taken: Result = { data: null, error: { code: "23505" } };

describe("createThread", () => {
  it("numbers an untitled thread when there already is one", async () => {
    const { client, inserts } = fakeSupabase([
      taken,
      { data: { id: "new" }, error: null },
    ]);
    expect(await createThread(client, "u")).toBe("new");
    expect(inserts.map((row) => row.title)).toEqual([
      "Untitled Thread",
      "Untitled Thread 2",
    ]);
  });

  it("gives up on any other failure", async () => {
    const { client } = fakeSupabase([{ data: null, error: { code: "42501" } }]);
    await expect(createThread(client, "u")).rejects.toEqual({ code: "42501" });
  });
});

describe("addToDailyNote", () => {
  const line = { p_entry: expect.objectContaining({ text: "A line" }) };

  it("adds to the day's note when there is one", async () => {
    const { client, inserts, rpc } = fakeSupabase([
      { data: [{ id: "today" }], error: null },
    ]);
    await addToDailyNote(client, "u", "Daily Note: Dec 22, 2026", "A line");
    expect(inserts).toEqual([]);
    expect(rpc).toHaveBeenCalledWith("append_thread_entry", {
      p_thread_id: "today",
      ...line,
    });
  });

  it("uses the one another device started a moment before", async () => {
    const { client, rpc } = fakeSupabase([
      { data: [], error: null },
      taken,
      { data: [{ id: "theirs" }], error: null },
    ]);
    await addToDailyNote(client, "u", "Daily Note: Dec 22, 2026", "A line");
    expect(rpc).toHaveBeenCalledWith("append_thread_entry", {
      p_thread_id: "theirs",
      ...line,
    });
  });
});
