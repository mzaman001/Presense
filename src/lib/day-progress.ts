import type { TaskRecord } from "@/lib/task-cache";
import type { Clock } from "@/lib/do-buckets";
import { dateKeyIn } from "@/lib/zoned-date";

/**
 * Today, counted: tasks due on today's date that are still open (whatever
 * the time, so 9 AM's task still counts at noon), and tasks finished today.
 */
export function dayProgress(
  tasks: Pick<TaskRecord, "deadline" | "start_date" | "status">[],
  doneTimes: string[],
  clock: Clock,
) {
  const today = dateKeyIn(new Date(clock.now), clock.timeZone);
  const isToday = (iso: string) =>
    dateKeyIn(new Date(iso), clock.timeZone) === today;
  const left = tasks.filter(
    (t) =>
      (t.status === "active" || t.status === "overdue") &&
      t.deadline &&
      isToday(t.deadline) &&
      !(t.start_date && Date.parse(t.start_date) > clock.now),
  ).length;
  const done = doneTimes.filter(isToday).length;
  const all = left + done;
  return {
    left,
    done,
    progress: all ? done / all : 0,
    allDone: left === 0 && done > 0,
  };
}

export function dayProgressLabel({
  left,
  done,
}: {
  left: number;
  done: number;
}): string {
  if (left > 0) return `${left} left today`;
  return done > 0 ? "All done for today" : "Nothing due today";
}
