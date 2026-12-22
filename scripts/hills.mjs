// The ink hills, shared by the scripts that draw a page's scene
// (generate-do-trail.mjs, generate-inbox-wire.mjs).

const STEP = 12;

const shape = (u, seed) =>
  Math.sin(u * 2.1) * 0.5 +
  Math.sin(u * 4.7 + seed) * 0.27 -
  Math.abs(Math.sin(u * 7.9 + seed * 2)) * 0.3 +
  Math.sin(u * 23 + seed) * 0.03;

/**
 * Three ridges, back to front: `y` base line, `a` height, `f` how many
 * peaks, `seed` where on the range. `zoom` below 1 shows fewer hills.
 */
export function ridgesOf({ height, seed, boost = 1, drop }) {
  return [
    { y: height - 84 - drop, a: 62 * boost, f: 4.6, seed },
    { y: height - 54 - drop * 0.7, a: 50, f: 5.3, seed: seed + 2.3 },
    { y: height - 26 - drop * 0.4, a: 30, f: 4.8, seed: seed + 5.1 },
  ];
}

/** The height of each ridge at any x. */
export const groundOf = (ridges, width, zoom) =>
  ridges.map(
    ({ y, a, f, seed }) =>
      (x) =>
        y + a * shape((x / width) * f * zoom + seed, seed),
  );

/** One ridge as a filled path, `bleed` wider than the screen on each side. */
export function ridgePath(at, { width, height, bleed }) {
  let last = Math.round(at(-bleed));
  let d = `M${-bleed} ${last}`;
  for (let x = -bleed + STEP; x < width + bleed + STEP; x += STEP) {
    const next = Math.round(at(x));
    d += `l${STEP} ${next - last}`;
    last = next;
  }
  return `${d}V${height}H${-bleed}Z`;
}
