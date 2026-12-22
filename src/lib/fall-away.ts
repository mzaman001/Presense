/**
 * Drops the page's `[data-falls]` parts out of view, one just after the
 * other, and returns a function that brings them back up. Used while the
 * focus timer opens over Home. Transform and opacity only, through the Web
 * Animations API, so it runs off the main thread while the timer mounts.
 * Does nothing under reduced motion.
 */
export function fallAway(): (() => void) | undefined {
  const calm =
    document.documentElement.classList.contains("reduce-motion") ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const parts = document.querySelectorAll<HTMLElement>("[data-falls]");
  if (calm || parts.length === 0) return undefined;

  const falling = [...parts].map((el, i) =>
    el.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: "translateY(30vh)", opacity: 0 },
      ],
      {
        duration: 260,
        delay: i * 20,
        easing: "cubic-bezier(0.65, 0, 0.35, 1)",
        fill: "forwards",
      },
    ),
  );
  return () => {
    for (const fall of falling) {
      // Back to the page's own styles: a finished fill would keep the parts
      // a containing block for any fixed panel inside them.
      fall.onfinish = () => fall.cancel();
      fall.reverse();
    }
  };
}
