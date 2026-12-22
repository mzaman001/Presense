const WORDS = [
  "No",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];
export const DAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/** "3 h 40", "3 h", "40 min". */
export function focusedFor(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

/**
 * The week in a sentence or two. A quieter week is only information, so it
 * is never called worse.
 */
export function weekInWords(
  done: number,
  doneLastWeek: number,
  dayCounts: number[],
): string {
  if (done === 0)
    return "Nothing finished yet this week. The hills rise as you go.";
  const gap = Math.abs(done - doneLastWeek);
  const compared =
    gap === 0
      ? "As many tasks as last week."
      : `${WORDS[gap] ?? gap} ${done > doneLastWeek ? "more" : "fewer"} ${gap === 1 ? "task" : "tasks"} than last week.`;
  const most = Math.max(...dayCounts);
  const fullest = dayCounts.flatMap((n, i) => (n === most ? [i] : []));
  return fullest.length === 1
    ? `${compared} ${DAY_NAMES[fullest[0]]} was your fullest day.`
    : compared;
}
