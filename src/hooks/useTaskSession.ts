"use client";

import { useSyncExternalStore } from "react";
import { useAppStore } from "@/store/useAppStore";
import { loadFocusTimer, remainingSeconds } from "@/lib/focus-timer";

function subscribeSecond(listener: () => void) {
  const id = setInterval(listener, 1000);
  return () => clearInterval(id);
}
const noSubscription = () => () => {};
const none = () => "";

/** "percent done|label", or "" while this task has no session. */
function read(taskId: string): string {
  const timer = loadFocusTimer();
  if (!timer || timer.taskId !== taskId) return "";
  const left = remainingSeconds(timer);
  const percent = Math.round((1 - left / timer.duration) * 100);
  const time = left < 60 ? "Under a minute" : `${Math.ceil(left / 60)} min`;
  const label =
    timer.phase !== "work"
      ? "On a break"
      : timer.pausedRemaining != null
        ? `Paused, ${time.toLowerCase()} left`
        : `${time} left`;
  return `${percent}|${label}`;
}

/**
 * The focus session running on a task, for its card. Only that one card
 * looks at the timer, and it re-renders when the minute or the percentage
 * changes, not every second.
 */
export function useTaskSession(taskId: string) {
  const open = useAppStore((s) => s.activeTimer?.taskId === taskId);
  const value = useSyncExternalStore(
    open ? subscribeSecond : noSubscription,
    open ? () => read(taskId) : none,
    none,
  );
  if (!value) return null;
  const [percent, label] = value.split("|");
  return { percent: Number(percent), label };
}
