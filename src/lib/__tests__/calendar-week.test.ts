import { describe, expect, it } from "vitest";
import {
  columnCounts,
  countByDate,
  localDate,
  localKey,
  monthTitle,
  stepDate,
  weekLabel,
  weekOf,
  weekRange,
} from "@/lib/calendar-week";
import { focusedFor, weekInWords } from "@/lib/week-words";

describe("calendar dates", () => {
  it("starts the week on Monday, across a new year", () => {
    expect(weekOf("2026-12-22")[0]).toBe("2026-12-21");
    expect(weekOf("2027-01-03")).toEqual(weekOf("2026-12-28"));
    expect(weekLabel(weekOf("2026-12-22"))).toBe("21 to 27");
    expect(weekLabel(weekOf("2026-12-22"), true)).toBe("21 to 27 December");
    expect(weekLabel(weekOf("2027-01-03"))).toBe("28 December to 3 January");
  });

  it("steps by day, week and month, keeping inside short months", () => {
    expect(stepDate("2026-12-31", "day", 1)).toBe("2027-01-01");
    expect(stepDate("2026-01-03", "week", -1)).toBe("2025-12-27");
    expect(stepDate("2026-01-31", "month", 1)).toBe("2026-02-28");
    expect(stepDate("2026-01-15", "month", -1)).toBe("2025-12-15");
  });

  it("names the year only outside this one, and round-trips local dates", () => {
    expect(monthTitle("2026-12-22", "2026-12-01")).toBe("December");
    expect(monthTitle("2027-01-02", "2026-12-22")).toBe("January 2027");
    expect(localKey(localDate("2026-03-29"))).toBe("2026-03-29");
  });
});

describe("the week's range", () => {
  it("counts by the zone's own dates", () => {
    const counts = countByDate(
      ["2026-12-22T20:00:00Z", "2026-12-22T10:00:00Z", null],
      "Asia/Kolkata",
    );
    expect(counts.get("2026-12-22")).toBe(1);
    expect(counts.get("2026-12-23")).toBe(1);
    expect(columnCounts(counts, "2026-12-22", "week")).toEqual([
      0, 1, 1, 0, 0, 0, 0,
    ]);
  });

  it("adds a month's weekdays together and leaves other months out", () => {
    const counts = new Map([
      ["2026-12-01", 1],
      ["2026-12-08", 2],
      ["2026-11-24", 5],
    ]);
    expect(columnCounts(counts, "2026-12-22", "month")[1]).toBe(3);
  });

  it("gives a busier day a higher peak, inside the box, however busy", () => {
    const { peaks, path } = weekRange([0, 1, 2, 5, 40, 0, 3]);
    // Measured from the top: a smaller number is higher.
    expect(peaks[4]).toBeLessThan(peaks[3]);
    expect(peaks[3]).toBeLessThan(peaks[0]);
    expect(Math.min(...peaks)).toBeGreaterThan(0);
    expect(path).not.toContain("NaN");
  });
});

describe("the week in words", () => {
  it("compares without judging", () => {
    expect(weekInWords(9, 7, [1, 4, 1, 1, 1, 1, 0])).toBe(
      "Two more tasks than last week. Tuesday was your fullest day.",
    );
    expect(weekInWords(2, 3, [1, 1, 0, 0, 0, 0, 0])).toBe(
      "One fewer task than last week.",
    );
    expect(weekInWords(0, 3, [0, 0, 0, 0, 0, 0, 0])).toMatch(/^Nothing/);
  });
  it("writes focus time plainly", () => {
    expect([0, 40, 180, 220, 185].map(focusedFor)).toEqual([
      "0 min",
      "40 min",
      "3 h",
      "3 h 40",
      "3 h 05",
    ]);
  });
});
