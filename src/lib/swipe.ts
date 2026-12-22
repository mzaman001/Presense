/** Dragging this far commits a row swipe, however slowly it was done. */
export const SWIPE_DISTANCE = 80;
/** A flick this fast (px/s) commits earlier… */
const FLICK_VELOCITY = 500;
/** …but only past this, so a shaky tap never completes or deletes a task. */
const FLICK_MIN_DISTANCE = 24;

/**
 * Which way a released row swipe should go, or null to spring back. A flick
 * counts only while it's still moving the way the row was dragged: pulling
 * back at the end is how people cancel.
 */
export function swipeDirection(
  offset: number,
  velocity: number,
): "left" | "right" | null {
  const direction = offset < 0 ? "left" : "right";
  const outward = Math.sign(velocity) === Math.sign(offset);
  // Released while being thrown back: a cancel, even past the distance.
  if (!outward && Math.abs(velocity) > FLICK_VELOCITY) return null;
  if (Math.abs(offset) > SWIPE_DISTANCE) return direction;
  if (
    outward &&
    Math.abs(velocity) > FLICK_VELOCITY &&
    Math.abs(offset) > FLICK_MIN_DISTANCE
  )
    return direction;
  return null;
}
