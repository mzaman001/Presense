import { describe, it, expect } from "vitest";
import { Key, Package, Pill, Plug } from "lucide-react";
import { commonPlaces } from "@/lib/locations";
import { isOldSighting, seenWords } from "@/lib/seen-words";
import { thingLook } from "@/lib/thing-icons";

const clock = {
  timeZone: "Asia/Kolkata",
  now: Date.parse("2026-12-23T04:00:00Z"),
};

describe("seenWords", () => {
  it.each([
    ["2026-12-23T01:00:00Z", "Seen today"],
    // Late on the 22nd in UTC, already the 23rd in India.
    ["2026-12-22T20:00:00Z", "Seen today"],
    ["2026-12-22T10:00:00Z", "Seen yesterday"],
    ["2026-12-11T10:00:00Z", "Seen 12 days ago"],
    ["2026-03-04T10:00:00Z", "Seen in March"],
    ["2025-12-04T10:00:00Z", "Seen in December 2025"],
  ])("%s reads as %s", (at, words) => {
    expect(seenWords(at, clock)).toBe(words);
  });

  it("asks again after 30 days", () => {
    expect(isOldSighting("2026-11-24T10:00:00Z", clock)).toBe(false);
    expect(isOldSighting("2026-11-23T10:00:00Z", clock)).toBe(true);
    expect(isOldSighting(null, clock)).toBe(false);
  });
});

describe("thingLook", () => {
  it.each([
    ["Spare keys", Key],
    ["Vitamin tablets", Pill],
    ["Phone cable", Plug],
    // Whole words only: "slides" holds "id", "open" holds "pen".
    ["Slides for the open day", Package],
  ])("%s", (name, icon) => {
    expect(thingLook(name).icon).toBe(icon);
  });
});

describe("commonPlaces", () => {
  it("puts the most used first and keeps the newest wording", () => {
    const at = (location_text: string, i: number) => ({
      id: String(i),
      item_name: "x",
      location_text,
      updated_at: null,
    });
    expect(
      commonPlaces(
        [
          "Car",
          "Desk",
          "desk ",
          "A very long description of one exact spot in the attic",
          "Shelf",
          "Bag",
          "Drawer",
        ].map(at),
      ),
    ).toEqual(["Desk", "Car", "Shelf", "Bag"]);
  });
});
