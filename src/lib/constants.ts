/** Task categories for someone who hasn't saved their own list. */
export const DEFAULT_DO_CATEGORIES = [
  "work",
  "study",
  "personal",
  "errand",
  "health",
];

export const DEFAULT_DO_COLORS: Record<string, string> = {
  work: "#3B82F6",
  study: "#8B5CF6",
  personal: "#10B981",
  errand: "#F59E0B",
  health: "#EF4444",
  other: "#9CA3AF",
};

/**
 * A category's colour as a CSS value for text, dots and tints: the token for
 * a built-in category, or the colour the user picked, kept at a lightness
 * that stays readable in the current mode. Not a hex: tint it with
 * color-mix(), never by appending an alpha.
 */
export function categoryInk(
  category: string | null | undefined,
  overrides: Record<string, string> | undefined,
): string {
  const picked = category ? overrides?.[category] : undefined;
  const builtIn = category ? DEFAULT_DO_COLORS[category] : undefined;
  if (picked && picked.toLowerCase() !== builtIn?.toLowerCase()) {
    return `oklch(from ${picked} var(--cat-l) c h)`;
  }
  return builtIn ? `var(--cat-${category})` : "var(--cat-other)";
}

/** Priority 1 to 4 (anything else reads as Low), named and coloured. */
export const PRIORITIES = [
  { value: 1, label: "Urgent", color: "var(--priority-urgent)" },
  { value: 2, label: "High", color: "var(--priority-high)" },
  { value: 3, label: "Medium", color: "var(--priority-medium)" },
  { value: 4, label: "Low", color: "var(--priority-low)" },
] as const;

/**
 * How long a completed task stays on screen so its completion moment (the
 * brush ensō closing, its dot landing, the brush strike-through; see
 * globals.css) can play, and the finished mark rest for a beat, before the
 * row is removed.
 */
export const COMPLETE_HOLD_MS = 560;

/**
 * Ritual times for a user who hasn't set them: the same as user_settings'
 * column defaults and the server's reminder job, so the app and the
 * notifications agree.
 */
export const DEFAULT_NUDGE_TIME = "10:00";
export const DEFAULT_SHUTDOWN_TIME = "18:00";
