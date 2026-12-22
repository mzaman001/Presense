import { describe, expect, it } from "vitest";
import { PHONE_WIRE, WIDE_WIRE, perches, wireY } from "../inbox-perches";

describe.each([
  ["wide", WIDE_WIRE, 36],
  ["phone", PHONE_WIRE, 29],
])("birds on the %s wire", (_, wire, birdWidth) => {
  it("has nobody on it when the inbox is empty", () => {
    expect(perches(0, wire)).toEqual([]);
  });

  it("shows one bird for each thought until the wire is full", () => {
    expect(perches(1, wire)).toHaveLength(1);
    expect(perches(4, wire)).toHaveLength(4);
    expect(perches(200, wire)).toHaveLength(wire.most);
  });

  it("puts every bird on the wire, left of the pole", () => {
    for (const { x, y } of perches(200, wire)) {
      expect(Math.abs(y - wireY(wire.curve, x))).toBeLessThanOrEqual(1);
      expect(x).toBeLessThan(wire.curve.px - 17);
    }
  });

  it("never stacks two birds", () => {
    for (let count = 2; count <= wire.most; count++) {
      const xs = perches(count, wire).map((p) => p.x);
      for (let i = 1; i < xs.length; i++)
        expect(xs[i] - xs[i - 1]).toBeGreaterThan(birdWidth * 0.75);
    }
  });
});

it("meets the pole at its top", () => {
  for (const { curve } of [WIDE_WIRE, PHONE_WIRE])
    expect(wireY(curve, curve.px)).toBe(curve.top);
});
