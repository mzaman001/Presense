/** The colours a thread can wear. The first is what a new one gets. */
export const THREAD_COLORS = [
  { value: "#e3875f", name: "clay" },
  { value: "#FBBF24", name: "amber" },
  { value: "#2DD4BF", name: "teal" },
  { value: "#60A5FA", name: "blue" },
  { value: "#A78BFA", name: "violet" },
  { value: "#F472B6", name: "pink" },
  { value: "#F87171", name: "red" },
] as const;

/** A thread's colour, dark or light enough to draw with in either mode. */
export const threadInk = (color: string | null | undefined) =>
  `oklch(from ${color || THREAD_COLORS[0].value} var(--cat-l) c h)`;
