import type { Clock } from "@/lib/do-buckets";
import { dateKeyIn } from "@/lib/zoned-date";

const DAY = 86_400_000;

/** Whole calendar days between a moment and now, in the clock's zone. */
export function daysSince(iso: string, clock: Required<Clock>): number {
  const day = (d: Date) => Date.parse(dateKeyIn(d, clock.timeZone));
  return Math.max(
    0,
    Math.round((day(new Date(clock.now)) - day(new Date(iso))) / DAY),
  );
}

/** Long enough ago that the thing may have moved. */
export function isOldSighting(
  iso: string | null,
  clock: Required<Clock>,
): boolean {
  return iso !== null && daysSince(iso, clock) >= 30;
}

/** "Seen yesterday", "Seen 12 days ago", "Seen in March". */
export function seenWords(iso: string | null, clock: Required<Clock>): string {
  if (!iso) return "";
  const days = daysSince(iso, clock);
  if (days === 0) return "Seen today";
  if (days === 1) return "Seen yesterday";
  if (days < 45) return `Seen ${days} days ago`;
  const year = (d: Date) => dateKeyIn(d, clock.timeZone).slice(0, 4);
  const at = new Date(iso);
  const sameYear = year(at) === year(new Date(clock.now));
  return `Seen in ${at.toLocaleDateString("en-US", {
    timeZone: clock.timeZone,
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  })}`;
}
