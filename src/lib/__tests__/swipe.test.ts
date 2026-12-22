import { describe, expect, it } from "vitest";
import { swipeDirection } from "@/lib/swipe";

describe("swipeDirection", () => {
  it("commits a slow drag past the distance", () => {
    expect(swipeDirection(-90, 0)).toBe("left");
    expect(swipeDirection(90, 0)).toBe("right");
  });
  it("commits a short, quick flick", () => {
    expect(swipeDirection(-40, -900)).toBe("left");
    expect(swipeDirection(40, 900)).toBe("right");
  });
  it("springs back a short slow drag and a shaky tap", () => {
    expect(swipeDirection(40, 100)).toBeNull();
    expect(swipeDirection(10, 2000)).toBeNull();
    expect(swipeDirection(0, 0)).toBeNull();
  });
  it("treats throwing the row back as a cancel", () => {
    expect(swipeDirection(-40, 900)).toBeNull();
    expect(swipeDirection(-100, 900)).toBeNull();
  });
});
