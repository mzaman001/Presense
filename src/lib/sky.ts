/** The four skies of the landscape. Each has a light and a dark version. */
export type Sky = "morning" | "day" | "evening" | "night";

/**
 * The sky for an hour (0–23). Breaks where `greetingFor` does (noon and
 * 6 PM), so "Good morning" never sits under an evening sky.
 */
export function skyFor(hour: number): Sky {
  if (hour < 5 || hour >= 21) return "night";
  if (hour < 12) return "morning";
  if (hour < 18) return "day";
  return "evening";
}
