import {
  addDaysKey,
  dateKeyIn,
  formatShortDate,
  formatShortDateWithYear,
  formatWeekday,
} from "@/lib/zoned-date";
import type { Thread, ThreadEntry } from "@/lib/think-threads";

/** What Think puts on its desk, worked out from the threads themselves. */

const DAY = 86_400_000;
/** A thread left alone this long is worth another look. */
const QUIET_DAYS = 21;
/** "Not now" puts it away for this long. */
const REST_DAYS = 30;

const DAILY_NOTE = "Daily Note: ";

/** Daily notes have no flag of their own; their title is the convention. */
export const isDailyNote = (thread: { title: string }) =>
  thread.title.startsWith(DAILY_NOTE);

/** "Daily Note: Dec 22, 2026", as the evening ritual writes it too. */
export const dailyNoteTitle = (now: Date, timeZone?: string) =>
  DAILY_NOTE + formatShortDateWithYear(now, timeZone);

/** A thread's name on its card, where a label already says "Daily note". */
export const cardTitle = (thread: { title: string }) =>
  isDailyNote(thread) ? thread.title.slice(DAILY_NOTE.length) : thread.title;

/** The thoughts written in a thread, without the tasks it led to. */
export const thoughtsIn = (thread: {
  entries?: ThreadEntry[] | null;
}): ThreadEntry[] => (thread.entries ?? []).filter((e) => !e.task_id);

/** The tasks a thread led to: entries that carry a task's id. */
export const tasksIn = (thread: { entries?: ThreadEntry[] | null }) =>
  (thread.entries ?? []).filter(
    (e): e is ThreadEntry & { task_id: string } => !!e.task_id,
  );

export const countThoughts = (n: number) =>
  n === 0 ? "No entries yet" : `${n} ${n === 1 ? "entry" : "entries"}`;

/**
 * The one old thread to offer again: the longest untouched, among those with
 * something written in them that weren't put away lately. Daily notes are
 * about their own day, so they never come back this way.
 */
export function worthAnotherLook(
  threads: Thread[],
  now: number,
): Thread | undefined {
  let oldest: Thread | undefined;
  for (const thread of threads) {
    if (isDailyNote(thread) || thoughtsIn(thread).length === 0) continue;
    if (now - Date.parse(thread.last_updated) < QUIET_DAYS * DAY) continue;
    const putAway = thread.stale_prompt_at;
    if (putAway && now - Date.parse(putAway) < REST_DAYS * DAY) continue;
    if (
      !oldest ||
      Date.parse(thread.last_updated) < Date.parse(oldest.last_updated)
    )
      oldest = thread;
  }
  return oldest;
}

const NUMBERS =
  "zero one two three four five six seven eight nine ten eleven".split(" ");

/** "six weeks on", "four months on", "over a year on" */
export function timeOn(from: string, now: number): string {
  const days = Math.floor((now - Date.parse(from)) / DAY);
  if (days >= 365) return "over a year on";
  const [n, unit] =
    days < 63
      ? [Math.max(1, Math.floor(days / 7)), "week"]
      : [Math.floor(days / 30.4), "month"];
  return `${NUMBERS[n]} ${unit}${n === 1 ? "" : "s"} on`;
}

/** "Today", "Yesterday", "Monday", "Nov 9", "Nov 9, 2025" */
export function dayName(at: string, now: number, timeZone?: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  const today = dateKeyIn(new Date(now), timeZone);
  const day = dateKeyIn(date, timeZone);
  if (day === today) return "Today";
  if (day === addDaysKey(today, -1)) return "Yesterday";
  if (day < today && day > addDaysKey(today, -7))
    return formatWeekday(date, timeZone);
  return day.slice(0, 4) === today.slice(0, 4)
    ? formatShortDate(date, timeZone)
    : formatShortDateWithYear(date, timeZone);
}

// Words that say nothing about what a thread is about.
const COMMON = new Set(
  (
    "about after again also always another anything back because been before being " +
    "best better both came cannot come could does doing done down each even ever " +
    "every feel felt find first from gave getting give goes going good great have " +
    "having here idea ideas into itself just keep kind know last less like little " +
    "long look made make many maybe might more most much must need never next note " +
    "nothing only other over people really right same should some something still " +
    "such sure take than that their them then there these they thing things think " +
    "this those thought through time today tomorrow took turn under until untitled " +
    "used very want wanted well went were what when where which while will with " +
    "without wonder work would year your thread"
  ).split(" "),
);

function wordsOf(text: string): Set<string> {
  const words = new Set<string>();
  for (const raw of text.toLowerCase().match(/\p{L}{4,}/gu) ?? []) {
    if (COMMON.has(raw)) continue;
    // "mornings" and "morning" are one word here.
    words.add(raw.length > 4 && raw.endsWith("s") ? raw.slice(0, -1) : raw);
  }
  return words;
}

/**
 * Up to `max` other threads that share words with this one. A word in the
 * title counts for more, and a word most threads use for less.
 */
export function closeTo(thread: Thread, others: Thread[], max = 3): Thread[] {
  const read = (t: Thread) => ({
    title: wordsOf(isDailyNote(t) ? "" : t.title),
    all: wordsOf(
      [isDailyNote(t) ? "" : t.title, ...thoughtsIn(t).map((e) => e.text)].join(
        " ",
      ),
    ),
  });
  const mine = read(thread);
  if (mine.all.size === 0) return [];
  const rest = others
    .filter((t) => t.id !== thread.id)
    .map((t) => ({ thread: t, ...read(t) }));
  const uses = new Map<string, number>();
  for (const { all } of rest)
    for (const word of all) uses.set(word, (uses.get(word) ?? 0) + 1);

  return (
    rest
      .map(({ thread: t, title, all }) => {
        let score = 0;
        for (const word of mine.all)
          if (all.has(word))
            score +=
              (1 + (mine.title.has(word) ? 1 : 0) + (title.has(word) ? 1 : 0)) /
              Math.sqrt(uses.get(word) ?? 1);
        return { t, score };
      })
      // One word somewhere in the text is chance; a word from a title isn't.
      .filter(({ score }) => score > 1)
      .sort((a, b) => b.score - a.score)
      .slice(0, max)
      .map(({ t }) => t)
  );
}
