import { describe, expect, it } from "vitest";
import { greetingFor } from "@/lib/greeting";
import { skyFor } from "@/lib/sky";

describe("skyFor", () => {
  it.each([
    [4, "night"],
    [5, "morning"],
    [11, "morning"],
    [12, "day"],
    [17, "day"],
    [18, "evening"],
    [20, "evening"],
    [21, "night"],
  ])("at %i:00 is %s", (hour, sky) => {
    expect(skyFor(hour)).toBe(sky);
  });

  it("never contradicts the greeting", () => {
    const fits: Record<string, string[]> = {
      "Good morning": ["morning", "night"],
      "Good afternoon": ["day"],
      "Good evening": ["evening", "night"],
    };
    for (let hour = 0; hour < 24; hour++) {
      expect(fits[greetingFor(hour)]).toContain(skyFor(hour));
    }
  });
});
