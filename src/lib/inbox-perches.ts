import { PHONE_CURVE, WIDE_CURVE, type WireCurve } from "./inbox-wire-curve";

export interface Perch {
  x: number;
  y: number;
}

interface Stretch {
  curve: WireCurve;
  /** Where birds sit, clear of the title on one side and the pole on the other. */
  from: number;
  to: number;
  gap: number;
  /** How many still read as separate birds. */
  most: number;
}

export const WIDE_WIRE: Stretch = {
  curve: WIDE_CURVE,
  from: 626,
  to: 1076,
  gap: 74,
  most: 12,
};
export const PHONE_WIRE: Stretch = {
  curve: PHONE_CURVE,
  from: 172,
  to: 322,
  gap: 44,
  most: 6,
};

/** The wire's height at x, left of the pole. */
export function wireY({ ax, low, mid, px, top }: WireCurve, x: number): number {
  const t = (x - ax) / (px - ax);
  return (1 - t) ** 2 * low + 2 * t * (1 - t) * mid + t * t * top;
}

/**
 * Where each of `count` birds sits, in the drawing's pixels. They keep a
 * natural, slightly uneven distance and move closer together when there are
 * many; past `most` no more fit, so the list is shorter than `count`.
 */
export function perches(count: number, wire: Stretch): Perch[] {
  const shown = Math.min(count, wire.most);
  const gap = Math.min(
    wire.gap,
    (wire.to - wire.from) / Math.max(1, shown - 1),
  );
  return Array.from({ length: shown }, (_, i) => {
    const x = wire.from + i * gap + Math.sin(i * 5) * gap * 0.1;
    // Whole pixels: a bird between two is blurred.
    return { x: Math.round(x), y: Math.round(wireY(wire.curve, x)) };
  });
}
