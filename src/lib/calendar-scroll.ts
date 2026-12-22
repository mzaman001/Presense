/**
 * The hour a day or week calendar opens at: two hours before now when today
 * is on screen, so what's next is in view, otherwise 8 AM (less an hour of
 * context).
 */
export function openingHour(showsToday: boolean, now: Date): number {
  if (!showsToday) return 7;
  return Math.max(0, now.getHours() + now.getMinutes() / 60 - 2);
}
