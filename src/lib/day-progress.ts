import type { TaskRecord } from "@/lib/task-cache";
import type { Clock } from "@/lib/do-buckets";
import { dateKeyIn } from "@/lib/zoned-date";

/**
 * Today, counted: tasks due on today's date that are still open (whatever
 * the time, so 9 AM's task still counts at noon), and tasks finished today.
 * `carried` is what's still open from days before; it isn't part of today's
 * share.
 */
export function dayProgress(
  tasks: Pick<TaskRecord, "deadline" | "start_date" | "status">[],
  doneTimes: string[],
  clock: Clock,
) {
  const today = dateKeyIn(new Date(clock.now), clock.timeZone);
  const isToday = (iso: string) =>
    dateKeyIn(new Date(iso), clock.timeZone) === today;
  const dueDays = tasks
    .filter(
      (t) =>
        (t.status === "active" || t.status === "overdue") &&
        !(t.start_date && Date.parse(t.start_date) > clock.now),
    )
    .flatMap((t) =>
      t.deadline ? [dateKeyIn(new Date(t.deadline), clock.timeZone)] : [],
    );
  const left = dueDays.filter((day) => day === today).length;
  const carried = dueDays.filter((day) => day < today).length;
  const done = doneTimes.filter(isToday).length;
  const all = left + done;
  return {
    left,
    done,
    carried,
    progress: all ? done / all : 0,
    allDone: left === 0 && done > 0,
  };
}

export function dayProgressLabel({
  left,
  done,
  carried = 0,
}: {
  left: number;
  done: number;
  carried?: number;
}): string {
  if (carried > 0) {
    const today =
      left > 0
        ? `${left} due today`
        : done > 0
          ? "Today's tasks done"
          : "Nothing due today";
    // No-break spaces: on a phone it wraps between the two, short of the flag
    // (.do-count), and never inside "8 carried over".
    return `${today}\u00a0· ${carried}\u00a0carried\u00a0over`;
  }
  if (left > 0) return `${left} left today`;
  return done > 0 ? "All done for today" : "Nothing due today";
}
