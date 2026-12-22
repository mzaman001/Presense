import { addDaysKey, dateKeyIn } from "@/lib/zoned-date";

/**
 * The calendar's dates as "YYYY-MM-DD" keys, and the shape of its mountain
 * range. No date library: this is part of Do's first load, the calendar
 * grids are not.
 */

export type CalendarSpan = "day" | "week" | "month";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const partsOf = (key: string) => key.split("-").map(Number);
const pad = (n: number) => String(n).padStart(2, "0");

/** 0 = Monday … 6 = Sunday. */
export function weekdayOf(key: string): number {
  return (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** The seven days, Monday first, of the week `key` is in. */
export function weekOf(key: string): string[] {
  const monday = addDaysKey(key, -weekdayOf(key));
  return Array.from({ length: 7 }, (_, i) => addDaysKey(monday, i));
}

/** One day, week or month forward (1) or back (-1). */
export function stepDate(key: string, span: CalendarSpan, by: 1 | -1): string {
  if (span === "day") return addDaysKey(key, by);
  if (span === "week") return addDaysKey(key, by * 7);
  const [y, m, d] = partsOf(key);
  const first = new Date(Date.UTC(y, m - 1 + by, 1));
  const year = first.getUTCFullYear();
  const month = first.getUTCMonth();
  // 31 January and a month on is 28 February, not 3 March.
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${pad(month + 1)}-${pad(Math.min(d, last))}`;
}

/** A key as midnight on that date in the browser, for the calendar grids. */
export function localDate(key: string): Date {
  const [y, m, d] = partsOf(key);
  return new Date(y, m - 1, d);
}

/** The calendar date a browser Date falls on, as a key. */
export function localKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "December", or "December 2025" outside `today`'s year. */
export function monthTitle(key: string, today: string): string {
  const [y, m] = partsOf(key);
  const name = MONTHS[m - 1];
  return today.startsWith(`${y}-`) ? name : `${name} ${y}`;
}

/** "21 to 27", or "28 December to 3 January" across two months. */
export function weekLabel(days: string[], withMonth = false): string {
  const [, m1, d1] = partsOf(days[0]);
  const [, m2, d2] = partsOf(days[6]);
  if (m1 !== m2) return `${d1} ${MONTHS[m1 - 1]} to ${d2} ${MONTHS[m2 - 1]}`;
  return `${d1} to ${d2}${withMonth ? ` ${MONTHS[m2 - 1]}` : ""}`;
}

/** How many of these moments fall on each date, in `timeZone`. */
export function countByDate(
  moments: (string | null)[],
  timeZone?: string,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const iso of moments) {
    if (!iso) continue;
    const key = dateKeyIn(new Date(iso), timeZone);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * What the seven columns under the range hold: that week's days, or for a
 * month every Monday together, every Tuesday, and so on, as its grid does.
 */
export function columnCounts(
  counts: Map<string, number>,
  key: string,
  span: CalendarSpan,
): number[] {
  if (span !== "month") return weekOf(key).map((day) => counts.get(day) ?? 0);
  const totals = new Array<number>(7).fill(0);
  const month = key.slice(0, 7);
  for (const [day, n] of counts)
    if (day.startsWith(month)) totals[weekdayOf(day)] += n;
  return totals;
}

/** The range's box: 100 units to a column, and real pixels of height. */
export const COLUMN = 100;
export const RANGE_HEIGHT = 124;

const GROUND = 24;
const EMPTY_DAY = 9;
const TALLEST = 74;
/** How far the hills run on past the columns, to the edges of a wide screen. */
const BEYOND = 1200;

/** Height of a day's own hill: in step with the busiest day of the week. */
function hillFor(count: number, busiest: number) {
  return EMPTY_DAY + (TALLEST - EMPTY_DAY) * (count / Math.max(3, busiest));
}

/**
 * The week as one mountain range: the busier the day, the higher its peak,
 * and an empty day is a low rise. Low hills carry it off both sides.
 */
export function weekRange(counts: number[]) {
  const busiest = Math.max(...counts);
  const hills = counts.map((count, i) => ({
    at: COLUMN * (i + 0.5),
    height: hillFor(count, busiest),
    width: 28 + 9 * (count / Math.max(3, busiest)),
  }));
  const end = COLUMN * counts.length;
  for (let i = 0; i * 130 < BEYOND; i++) {
    const height = 19 + 9 * Math.sin(i * 2.3 + 1);
    hills.push({ at: -72 - i * 130, height, width: 52 });
    hills.push({ at: end + 68 + i * 130, height: height - 3, width: 52 });
  }
  const y = (x: number) => {
    let rise = GROUND + 1.6 * Math.sin(x / 13) + Math.sin(x / 5.7);
    for (const hill of hills) {
      const far = (x - hill.at) / hill.width;
      if (Math.abs(far) < 4) rise += hill.height * Math.exp(-far * far);
    }
    return +(RANGE_HEIGHT - rise).toFixed(1);
  };
  let path = `M${-BEYOND} ${RANGE_HEIGHT}`;
  for (let x = -BEYOND; x <= end + BEYOND; x += x < 0 || x >= end ? 12 : 5)
    path += `L${x} ${y(x)}`;
  return {
    path: `${path}V${RANGE_HEIGHT}Z`,
    /** Where each day's peak is, from the top of the box. */
    peaks: counts.map((_, i) => y(COLUMN * (i + 0.5))),
  };
}
