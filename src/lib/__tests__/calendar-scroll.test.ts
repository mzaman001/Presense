import { describe, expect, it } from "vitest";
import { openingHour } from "@/lib/calendar-scroll";

describe("openingHour", () => {
  it("opens two hours before now when today is shown", () => {
    expect(openingHour(true, new Date(2026, 11, 22, 14, 30))).toBe(12.5);
  });
  it("never opens before midnight", () => {
    expect(openingHour(true, new Date(2026, 11, 22, 1, 0))).toBe(0);
  });
  it("opens on the morning for other days", () => {
    expect(openingHour(false, new Date(2026, 11, 22, 22, 0))).toBe(7);
  });
});
