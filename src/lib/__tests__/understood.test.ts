import { describe, expect, it } from "vitest";
import { understoodRanges } from "../understood";

const parts = (text: string, title: string) =>
  understoodRanges(text, title).map(([a, b]) => text.slice(a, b));

describe("understoodRanges", () => {
  it("finds the words the title left out, joined", () => {
    expect(
      parts("Call the dentist tomorrow at 2 #health", "Call the dentist"),
    ).toEqual(["tomorrow at 2 #health"]);
    expect(parts("tomorrow call Sam p1", "Call Sam")).toEqual([
      "tomorrow",
      "p1",
    ]);
  });

  it("marks nothing in a plain line, or a rewritten one", () => {
    expect(parts("Call Sam", "Call Sam")).toEqual([]);
    expect(parts("keys are in the drawer", "Keys: drawer")).toEqual([]);
    expect(parts("", "")).toEqual([]);
  });

  it("matches a repeated word where the title has it", () => {
    expect(parts("today plan today", "plan today")).toEqual(["today"]);
  });
});
