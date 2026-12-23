import { describe, it, expect, vi } from "vitest";
import { deletedWords, fetchTrash } from "@/lib/trash";

type Rows = Record<string, unknown>[];

function mockClient(byTable: Record<string, Rows | Error>) {
  const from = vi.fn((table: string) => {
    const result = byTable[table];
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "limit", "overrideTypes"]) {
      q[m] = vi.fn(() => q);
    }
    q.then = (resolve: (v: unknown) => void) =>
      resolve(
        result instanceof Error
          ? { data: null, error: result }
          : { data: result ?? [], error: null },
      );
    return q;
  });
  return { client: { from } as never, from };
}

describe("fetchTrash", () => {
  it("merges all three tables, newest deletion first", async () => {
    const { client } = mockClient({
      items: [{ id: "i1", deleted_at: "2026-09-01T00:00:00Z", title: "Task" }],
      threads: [
        { id: "t1", deleted_at: "2026-09-03T00:00:00Z", title: "Thread" },
      ],
      locations: [
        { id: "l1", deleted_at: "2026-09-02T00:00:00Z", item_name: "Keys" },
      ],
    });

    const entries = await fetchTrash(client, "u1", null);

    expect(entries.map((e) => [e.id, e.label, e.typeLabel])).toEqual([
      ["t1", "Thread", "Thread"],
      ["l1", "Keys", "Item"],
      ["i1", "Task", "Task"],
    ]);
  });

  it("queries only the filtered table", async () => {
    const { client, from } = mockClient({ threads: [] });
    await fetchTrash(client, "u1", "thread");
    expect(from.mock.calls.map(([t]) => t)).toEqual(["threads"]);
  });

  it("throws instead of reporting an empty trash when a query fails", async () => {
    const { client } = mockClient({
      items: [],
      threads: new Error("boom"),
      locations: [],
    });
    await expect(fetchTrash(client, "u1", null)).rejects.toThrow("boom");
  });
});

describe("deletedWords", () => {
  const clock = {
    now: Date.parse("2026-12-23T12:00:00Z"),
    timeZone: "Asia/Kolkata",
  };

  it("counts days in the user's zone, not the runtime's", () => {
    // 20:00 UTC on the 21st is already the 22nd in India.
    expect(deletedWords("2026-12-21T20:00:00Z", clock)).toBe("yesterday");
    expect(
      deletedWords("2026-12-21T20:00:00Z", { ...clock, timeZone: "UTC" }),
    ).toBe("Dec 21");
    expect(deletedWords("2026-12-23T02:00:00Z", clock)).toBe("today");
  });

  it("names the year once it's another one", () => {
    expect(
      deletedWords("2026-12-14T08:00:00Z", {
        ...clock,
        now: Date.parse("2027-01-05T12:00:00Z"),
      }),
    ).toBe("Dec 14, 2026");
  });
});
