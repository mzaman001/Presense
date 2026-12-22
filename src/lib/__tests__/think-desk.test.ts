import { describe, expect, it } from "vitest";
import {
  closeTo,
  dailyNoteTitle,
  dayName,
  tasksIn,
  thoughtsIn,
  timeOn,
  worthAnotherLook,
} from "@/lib/think-desk";
import type { Thread } from "@/lib/think-threads";

const NOW = Date.parse("2026-12-22T09:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

const thread = (id: string, over: Partial<Thread> = {}): Thread => ({
  id,
  title: id,
  color_accent: "#e3875f",
  entries: [{ text: "A thought", created_at: ago(40) }],
  stale_prompt: null,
  last_updated: ago(40),
  status: "active",
  is_pinned: false,
  ...over,
});

describe("worthAnotherLook", () => {
  it("offers the thread left alone the longest", () => {
    const threads = [
      thread("recent", { last_updated: ago(5) }),
      thread("old", { last_updated: ago(30) }),
      thread("oldest", { last_updated: ago(60) }),
    ];
    expect(worthAnotherLook(threads, NOW)?.id).toBe("oldest");
  });

  it("leaves out daily notes, empty threads and ones put away lately", () => {
    const threads = [
      thread("Daily Note: Nov 1, 2026"),
      thread("empty", { entries: [] }),
      thread("put away", { stale_prompt_at: ago(2) }),
    ];
    expect(worthAnotherLook(threads, NOW)).toBeUndefined();
    // "Not now" isn't "never".
    expect(
      worthAnotherLook([thread("again", { stale_prompt_at: ago(31) })], NOW)
        ?.id,
    ).toBe("again");
  });
});

describe("times on the desk", () => {
  it("says how long a thread has waited", () => {
    expect(timeOn(ago(21), NOW)).toBe("three weeks on");
    expect(timeOn(ago(44), NOW)).toBe("six weeks on");
    expect(timeOn(ago(62), NOW)).toBe("eight weeks on");
    expect(timeOn(ago(63), NOW)).toBe("two months on");
    expect(timeOn(ago(364), NOW)).toBe("eleven months on");
    expect(timeOn(ago(400), NOW)).toBe("over a year on");
  });

  it("names days in the given timezone", () => {
    const late = "2026-12-21T20:00:00Z";
    expect(dayName(late, NOW, "UTC")).toBe("Yesterday");
    // Already the 22nd in India.
    expect(dayName(late, NOW, "Asia/Kolkata")).toBe("Today");
    expect(dayName(ago(3), NOW, "UTC")).toBe("Saturday");
    expect(dayName(ago(7), NOW, "UTC")).toBe("Dec 15");
    expect(dayName("2025-11-09T12:00:00Z", NOW, "UTC")).toBe("Nov 9, 2025");
    expect(dayName("not a date", NOW)).toBe("");
  });

  it("titles the daily note the way the evening ritual does", () => {
    expect(dailyNoteTitle(new Date(NOW), "UTC")).toBe(
      "Daily Note: Dec 22, 2026",
    );
  });
});

describe("tasks a thread led to", () => {
  it("keeps them apart from its thoughts", () => {
    const t = thread("t", {
      entries: [
        { text: "A thought", created_at: ago(2) },
        { text: "Do it", created_at: ago(1), task_id: "task-1" },
      ],
    });
    expect(thoughtsIn(t).map((e) => e.text)).toEqual(["A thought"]);
    expect(tasksIn(t).map((e) => e.task_id)).toEqual(["task-1"]);
  });
});

describe("closeTo", () => {
  const says = (id: string, title: string, text: string) =>
    thread(id, { title, entries: [{ text, created_at: ago(1) }] });

  it("finds threads that share words, the closest first", () => {
    const mine = says("me", "Working mornings only", "Walks in the afternoon");
    const others = [
      mine,
      says("walks", "Things that calm me", "Long walks and an afternoon nap"),
      says("morning", "A slow morning", "Coffee, then a walk"),
      says("podcast", "Names for the podcast", "Slow signal"),
    ];
    const found = closeTo(mine, others).map((t) => t.id);
    expect(found).toEqual(expect.arrayContaining(["walks", "morning"]));
    expect(found).not.toContain("podcast");
    expect(found).not.toContain("me");
  });

  it("isn't fooled by common words, and finds nothing in an empty thread", () => {
    const mine = says("me", "What would I want", "Something about this");
    const other = says("o", "What would they want", "Something about that");
    expect(closeTo(mine, [other])).toEqual([]);
    expect(closeTo(thread("", { title: "", entries: [] }), [other])).toEqual(
      [],
    );
  });
});
