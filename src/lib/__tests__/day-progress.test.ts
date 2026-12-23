import { describe, expect, it } from "vitest";
import { dayProgress, dayProgressLabel } from "../day-progress";
import { categoryInk } from "../constants";

// Noon on 5 October in Kolkata.
const clock = {
  now: Date.parse("2026-10-05T06:30:00Z"),
  timeZone: "Asia/Kolkata",
};
const task = (deadline: string | null, extra = {}) => ({
  deadline,
  start_date: null,
  status: "active",
  ...extra,
});

describe("dayProgress", () => {
  it("counts today's date in the user's zone, whatever the hour", () => {
    const day = dayProgress(
      [
        task("2026-10-05T03:30:00Z"), // 9 AM today, already past
        task("2026-10-05T18:00:00Z"), // 11:30 PM today
        task("2026-10-05T19:00:00Z"), // half past midnight, tomorrow
        task("2026-10-04T10:00:00Z"), // yesterday
        task(null),
        task("2026-10-05T12:00:00Z", { start_date: "2026-10-05T11:00:00Z" }),
      ],
      ["2026-10-05T01:00:00Z", "2026-10-04T18:00:00Z"],
      clock,
    );
    expect(day).toMatchObject({ left: 2, done: 1, allDone: false });
    expect(day.progress).toBeCloseTo(1 / 3);
  });

  it("reaches the top only when something was done and nothing is left", () => {
    expect(dayProgress([], [], clock)).toMatchObject({
      progress: 0,
      allDone: false,
    });
    const done = dayProgress([], ["2026-10-05T05:00:00Z"], clock);
    expect(done).toMatchObject({ progress: 1, allDone: true });
    expect(dayProgressLabel(done)).toBe("All done for today");
    expect(dayProgressLabel({ left: 3, done: 1 })).toBe("3 left today");
  });
});

// "All done for today" used to stand above a column of earlier tasks that
// were still open.
describe("the line under the mountain, with earlier tasks still open", () => {
  const yesterday = task("2026-10-04T10:00:00Z");
  const thisMorning = task("2026-10-05T03:30:00Z");
  const doneToday = ["2026-10-05T01:00:00Z"];
  const label = (tasks: ReturnType<typeof task>[], done: string[] = []) =>
    dayProgressLabel(dayProgress(tasks, done, clock)).replaceAll("\u00a0", " ");

  it("only breaks between its two halves", () => {
    expect(
      dayProgressLabel({ left: 0, done: 1, carried: 2 }).split("· "),
    ).toEqual(["Today's tasks done\u00a0", "2\u00a0carried\u00a0over"]);
  });

  it("says today's are done and how many were carried over", () => {
    expect(label([yesterday], doneToday)).toBe(
      "Today's tasks done · 1 carried over",
    );
  });

  it("counts today's and earlier ones apart, never one twice", () => {
    // 9 AM's task has passed but is still today's.
    expect(label([thisMorning, yesterday], doneToday)).toBe(
      "1 due today · 1 carried over",
    );
  });

  it("says nothing is due today when only earlier ones are open", () => {
    expect(label([yesterday, yesterday])).toBe(
      "Nothing due today · 2 carried over",
    );
  });

  it("goes by the user's own midnight", () => {
    // 11:30 PM yesterday and 12:30 AM today, in Kolkata.
    expect(
      label([task("2026-10-04T18:00:00Z"), task("2026-10-04T19:00:00Z")]),
    ).toBe("1 due today · 1 carried over");
  });

  it("leaves out finished, inbox and not-yet-started tasks", () => {
    const past = "2026-10-04T10:00:00Z";
    expect(
      label(
        [
          task(past, { status: "done" }),
          task(past, { status: "inbox" }),
          task(past, { start_date: "2026-10-06T10:00:00Z" }),
        ],
        doneToday,
      ),
    ).toBe("All done for today");
  });

  it("changes nothing about the walked path", () => {
    expect(dayProgress([yesterday], doneToday, clock)).toMatchObject({
      left: 0,
      done: 1,
      progress: 1,
      allDone: true,
    });
  });
});

describe("categoryInk", () => {
  it("uses the token for a built-in, and for its old default", () => {
    expect(categoryInk("work", undefined)).toBe("var(--cat-work)");
    expect(categoryInk("work", { work: "#3b82f6" })).toBe("var(--cat-work)");
  });
  it("keeps a picked colour's hue at a readable lightness", () => {
    expect(categoryInk("work", { work: "#ff0000" })).toBe(
      "oklch(from #ff0000 var(--cat-l) c h)",
    );
    expect(categoryInk("garden", {})).toBe("var(--cat-other)");
  });
});
