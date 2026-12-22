"use client";
import React, { useMemo, useState } from "react";
import { m, useMotionValue, useTransform, animate } from "framer-motion";
import { createClient } from "@/lib/supabase";
import {
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  Moon,
  Play,
  Repeat,
  Timer,
  Trash2,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { cn, formatRRule } from "@/lib/utils";
import { SWIPE_DISTANCE, swipeDirection } from "@/lib/swipe";
import { formatMinutes } from "@/lib/format-minutes";
import { formatReminderTime, upcomingReminder } from "@/lib/reminder-times";
import { categoryInk, PRIORITIES } from "@/lib/constants";
import { useTaskSession } from "@/hooks/useTaskSession";
import { toast } from "sonner";
import {
  addTaskToCaches,
  removeTaskFromCaches,
  updateTaskInCaches,
  readSubtasks,
  type TaskRecord,
} from "@/lib/task-cache";
import { useQueryClient } from "@tanstack/react-query";
import { useHaptics } from "@/hooks/useHaptics";
import { moveItemToTrashPatch, restoreItemPatch } from "@/lib/item-lifecycle";
import { Icon as UiIcon } from "@/components/ui/Icon";
import { Enso } from "@/components/ui/Enso";
import { isStuck } from "@/lib/stuck-tasks";
import { useDisplayClock } from "@/lib/display-clock";
import type { Clock as ListClock } from "@/lib/do-buckets";
import {
  addDaysKey,
  dateKeyIn,
  deviceTimeZone,
  formatClockTime,
  formatShortDate,
  formatWeekday,
} from "@/lib/zoned-date";

/** Midnight and 23:59 are how "some time that day" is stored. */
const NO_TIME = /^(12:00 AM|11:59 PM)$/;

/**
 * When a task is due, in the list's timezone: "4:30 PM", "Today",
 * "Tomorrow, 9:00 AM", "Oct 7". From an earlier day it reads "From Oct 7":
 * a red "Overdue" on every late task feeds the guilt that drives avoidance.
 */
function formatDeadline(d: string | null, clock: ListClock) {
  if (!d) return null;
  const date = new Date(d);
  const day = dateKeyIn(date, clock.timeZone);
  const today = dateKeyIn(new Date(clock.now), clock.timeZone);
  const short = formatShortDate(date, clock.timeZone);
  if (day < today) return { late: true, text: `From ${short}` };
  const clockTime = formatClockTime(date, clock.timeZone);
  const time = NO_TIME.test(clockTime) ? "" : clockTime;
  if (day === today) return { late: false, text: time || "Today" };
  const name = day === addDaysKey(today, 1) ? "Tomorrow" : short;
  return { late: false, text: time ? `${name}, ${time}` : name };
}

/** "Back at 3:00 PM", "Back tomorrow", "Back on Monday", "Back on Oct 7". */
function formatReturn(at: Date, clock: ListClock) {
  const day = dateKeyIn(at, clock.timeZone);
  const today = dateKeyIn(new Date(clock.now), clock.timeZone);
  if (day === today) return `Back at ${formatClockTime(at, clock.timeZone)}`;
  if (day === addDaysKey(today, 1)) return "Back tomorrow";
  return `Back on ${
    day < addDaysKey(today, 7)
      ? formatWeekday(at, clock.timeZone)
      : formatShortDate(at, clock.timeZone)
  }`;
}

/** Up to eight steps read as a bar; more would be too thin to count. */
const MAX_STEP_MARKS = 8;

const SWIPE_DELETE_THRESHOLD = -SWIPE_DISTANCE;
const SWIPE_COMPLETE_THRESHOLD = SWIPE_DISTANCE;

export const TaskCard = React.memo(
  ({
    task,
    completing,
    completeTask,
    openEditPanel,
    fetchTasks,
  }: {
    /* @todo: Untyped usage justified per TOOL-01 */

    task: TaskRecord;
    completing: string | null;
    completeTask: (e: React.MouseEvent, id: string) => void;
    /* @todo: Untyped usage justified per TOOL-01 */

    openEditPanel: (task: TaskRecord) => void;
    fetchTasks: () => void;
  }) => {
    const userSettings = useAppStore((s) => s.userSettings);
    const setActiveTimer = useAppStore((s) => s.setActiveTimer);
    const setStuckHelpTask = useAppStore((s) => s.setStuckHelpTask);
    const markMutation = useAppStore((s) => s.markMutation);
    const supabase = useMemo(() => createClient(), []);
    const [deleted, setDeleted] = useState(false);
    const queryClient = useQueryClient();
    const haptics = useHaptics();

    const dragX = useMotionValue(0);
    const deleteOpacity = useTransform(
      dragX,
      [0, SWIPE_DELETE_THRESHOLD],
      [0, 1],
    );
    const deleteScale = useTransform(
      dragX,
      [0, SWIPE_DELETE_THRESHOLD],
      [0.7, 1],
    );
    const completeOpacity = useTransform(
      dragX,
      [0, SWIPE_COMPLETE_THRESHOLD],
      [0, 1],
    );
    const completeScale = useTransform(
      dragX,
      [0, SWIPE_COMPLETE_THRESHOLD],
      [0.7, 1],
    );
    const cardX = dragX;

    // The list's timezone and moment, so a server-rendered card matches.
    const clock = useDisplayClock();
    const due = formatDeadline(task.deadline, clock);
    const session = useTaskSession(task.id);
    const openRunningTimer = useAppStore((s) => s.openRunningTimer);
    const subtasks = readSubtasks(task.subtasks);
    const completedSubtasks = subtasks.filter((st) => st.completed).length;
    const priority = Number(task.priority) || 4;
    const categoryColor = categoryInk(
      task.category,
      userSettings?.do_category_colors,
    );
    const { label: priorityLabel, color: priorityColor } =
      PRIORITIES[priority - 1] ?? PRIORITIES[3];
    const isCompleting = completing === task.id;

    /* BUG-44 — swipe and hover trash button share one soft-delete path:
       optimistic cache removal → moveItemToTrashPatch() → toast with Undo.
       DS-11: soft delete never shows a confirmation dialog. */
    const handleTaskDelete = async () => {
      const rollback = removeTaskFromCaches(queryClient, task.id);

      try {
        const { error } = await supabase
          .from("items")
          .update(moveItemToTrashPatch())
          .eq("id", task.id);
        if (error) throw error;

        markMutation();
        fetchTasks();

        toast.success("Task moved to trash", {
          action: {
            label: "Undo",
            onClick: async () => {
              const undoRollback = addTaskToCaches(queryClient, task);
              try {
                const { error: undoError } = await supabase
                  .from("items")
                  .update(restoreItemPatch("active"))
                  .eq("id", task.id);
                if (undoError) throw undoError;
                fetchTasks();
              } catch {
                undoRollback();
                toast.error("Failed to restore task");
              }
            },
          },
        });
      } catch {
        rollback();

        animate(dragX, 0, { duration: 0.3 });
        setDeleted(false);
        toast.error("Failed to move task to trash");
      }
    };

    /* @todo: Untyped usage justified per TOOL-01 */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handleDragEnd = async (_: any, info: any) => {
      const swipe = swipeDirection(info.offset.x, info.velocity.x);
      if (swipe === "left") {
        haptics.heavy();

        // Animate out card locally
        animate(dragX, -300, { duration: 0.25 });
        setDeleted(true);

        await handleTaskDelete();
      } else if (swipe === "right" && !isCompleting) {
        /* BUG-44 follow-up: the swipe-to-complete reveal layer above was
           purely cosmetic — releasing past SWIPE_COMPLETE_THRESHOLD never
           called completeTask, so the gesture did nothing and no haptic
           ever fired for it. Route it through the same completeTask used
           by the checkbox tap so both paths share one behavior (and its
           haptics.success() call, do/page.tsx). */
        animate(dragX, 300, { duration: 0.25 });
        try {
          await completeTask(
            { stopPropagation: () => {} } as React.MouseEvent,
            task.id,
          );
        } catch {
          animate(dragX, 0, { duration: 0.3 });
        }
      } else {
        animate(dragX, 0, { type: "spring", stiffness: 400, damping: 40 });
      }
    };

    /* BUG-44 — hover trash button; stops propagation so the card's edit
       panel doesn't open on delete click. */
    const handleHoverDeleteClick = async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (deleted) return;
      haptics.heavy();
      animate(dragX, -300, { duration: 0.25 });
      setDeleted(true);
      await handleTaskDelete();
    };

    const snoozedUntil =
      task.snoozed_until && Date.parse(task.snoozed_until) > clock.now
        ? new Date(task.snoozed_until)
        : null;
    // A snooze from a reminder sets both to the same time; say it once.
    const reminder = upcomingReminder(task, clock.now);
    const showReminder =
      reminder &&
      (!snoozedUntil || snoozedUntil.getTime() !== reminder.getTime());
    const timeSpent = formatMinutes(task.time_spent_minutes);
    const estimate = formatMinutes(task.time_estimate);
    const time =
      timeSpent && estimate
        ? `${timeSpent} of ${estimate}`
        : timeSpent
          ? `${timeSpent} spent`
          : estimate;
    // One state at a time, the most useful one first.
    const state = isCompleting
      ? "done"
      : session
        ? "run"
        : snoozedUntil
          ? "rest"
          : isStuck(task, clock.now)
            ? "moved"
            : due?.late
              ? "late"
              : "plain";
    const shortTitle = String(task.title ?? "task").slice(0, 40);

    const cancelSnooze = async (e: React.MouseEvent) => {
      e.stopPropagation();
      const rollback = updateTaskInCaches(queryClient, task.id, {
        snoozed_until: null,
      });
      try {
        markMutation();
        const { error } = await supabase
          .from("items")
          .update({ snoozed_until: null })
          .eq("id", task.id);
        if (error) throw error;
        fetchTasks();
      } catch {
        rollback();
        toast.error("Failed to cancel snooze");
      }
    };

    return (
      <m.div
        layout
        layoutId={task.id}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{
          opacity: 0,
          scale: 0.97,
          x: -16,
          transition: { duration: 0.24, ease: [0.4, 0, 1, 1] },
        }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="task-card-wrapper group relative rounded-[18px]"
      >
        {/* Swipe-to-complete reveal layer */}
        <m.div
          className="absolute inset-0 flex items-center justify-start overflow-hidden rounded-[18px] bg-[var(--status-done-dim)] pl-5"
          style={{ opacity: completeOpacity }}
        >
          <m.div style={{ scale: completeScale }}>
            <UiIcon
              className="h-5 w-5 text-[var(--status-done)]"
              icon={Check}
            />
          </m.div>
        </m.div>

        {/* Swipe-to-delete reveal layer */}
        <m.div
          className="absolute inset-0 flex items-center justify-end overflow-hidden rounded-[18px] bg-[var(--status-danger-dim)] pr-5"
          style={{ opacity: deleteOpacity }}
        >
          <m.div style={{ scale: deleteScale }}>
            <UiIcon
              className="h-5 w-5 text-[var(--status-danger)]"
              icon={Trash2}
            />
          </m.div>
        </m.div>

        {/* Draggable card */}
        <m.div
          drag="x"
          dragConstraints={{ left: -120, right: 120 }}
          dragElastic={{ left: 0.15, right: 0.15 }}
          onDragEnd={handleDragEnd}
          style={{ x: cardX }}
          transition={{ duration: 0.25 }}
          className="relative"
        >
          {/* A ring for the priority, the title, an optional first step and
              one line of details. What makes this task different today
              (running, resting, moved, from an earlier day) is the card's
              own look, set by data-state in globals.css. */}
          <div
            onClick={() => openEditPanel(task)}
            data-state={state}
            className="task-card"
          >
            <button
              type="button"
              onClick={(e) => completeTask(e, task.id)}
              aria-label={`Complete ${shortTitle}`}
              aria-pressed={isCompleting}
              title={`${priorityLabel} priority`}
              className={cn("task-check", isCompleting && "checked")}
              style={
                {
                  "--check-ring": priorityColor,
                  "--ran": session ? `${session.percent}%` : undefined,
                } as React.CSSProperties
              }
            >
              {isCompleting ? (
                <Enso size={33} draw />
              ) : state === "rest" ? (
                <Moon aria-hidden="true" />
              ) : task.recurrence && !session ? (
                <Repeat aria-hidden="true" />
              ) : null}
            </button>

            <div className={cn("min-w-0 flex-1", isCompleting && "is-done")}>
              <p
                // Element Timing: reports when task titles first paint, the
                // metric the Do page's load work is measured against.
                // (not in React's attribute types, hence the spread)
                {...{ elementtiming: "task-title" }}
                className="task-card-title line-clamp-2"
              >
                {/* A real button, so keyboard and screen-reader users can
                    open the task too; the card-wide click is pointer only. */}
                <button
                  type="button"
                  aria-label={`Edit ${task.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    openEditPanel(task);
                  }}
                  className="rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  <span className="task-title-strike">{task.title}</span>
                </button>
              </p>

              {task.first_step && (
                <p className="task-card-step">
                  <ArrowRight aria-hidden="true" />
                  <span className="truncate">{task.first_step}</span>
                </p>
              )}

              <div className="task-meta">
                <span className="sr-only">{priorityLabel} priority</span>
                {due &&
                  (due.late ? (
                    <span
                      className="label-chip"
                      style={{ "--k": "var(--warn)" } as React.CSSProperties}
                    >
                      <CalendarDays aria-hidden="true" />
                      {due.text}
                    </span>
                  ) : (
                    <span>
                      <CalendarDays aria-hidden="true" />
                      {due.text}
                    </span>
                  ))}
                {showReminder && (
                  <span>
                    <Bell aria-hidden="true" />
                    <span className="sr-only">Reminder </span>
                    {formatReminderTime(
                      reminder,
                      new Date(clock.now),
                      clock.timeZone ?? deviceTimeZone(),
                    )}
                  </span>
                )}
                {task.recurrence && (
                  <span>
                    <Repeat aria-hidden="true" />
                    {formatRRule(task.recurrence)}
                  </span>
                )}
                {time && (
                  <span>
                    <Timer aria-hidden="true" />
                    {time}
                  </span>
                )}
                {subtasks.length > 0 && (
                  <span>
                    {subtasks.length <= MAX_STEP_MARKS && (
                      <span aria-hidden="true" className="step-marks">
                        {subtasks.map((_, i) => (
                          <i
                            key={i}
                            data-done={i < completedSubtasks || undefined}
                          />
                        ))}
                      </span>
                    )}
                    {completedSubtasks} of {subtasks.length}
                    <span className="sr-only"> steps done</span>
                  </span>
                )}
                {task.category && (
                  <span
                    className="label-chip capitalize"
                    style={{ "--k": categoryColor } as React.CSSProperties}
                  >
                    <i aria-hidden="true" />
                    {task.category}
                  </span>
                )}
              </div>
            </div>

            <div className="task-card-actions">
              {/* Shown on hover or focus with a fine pointer. On phones a
                  swipe does this, so the button is desktop only. */}
              <button
                type="button"
                onClick={handleHoverDeleteClick}
                aria-label={`Move ${shortTitle} to trash`}
                title="Move to trash"
                className="row-actions task-action task-action-danger !hidden md:!flex"
              >
                <UiIcon size={16} icon={Trash2} />
              </button>
              {(state === "plain" || state === "late") && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveTimer({
                      taskId: task.id,
                      taskTitle: task.title,
                      firstStep: task.first_step,
                    });
                  }}
                  title="Start focus session"
                  aria-label={`Start focus session: ${shortTitle}`}
                  className="task-action task-action-play"
                >
                  <UiIcon size={19} icon={Play} />
                </button>
              )}
            </div>

            {state === "run" && session && (
              <div className="task-extra">
                <span>{session.label}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openRunningTimer();
                  }}
                >
                  <Timer aria-hidden="true" /> Open timer
                </button>
              </div>
            )}
            {state === "rest" && snoozedUntil && (
              <div className="task-extra">
                <span>{formatReturn(snoozedUntil, clock)}</span>
                <button
                  type="button"
                  onClick={cancelSnooze}
                  aria-label={`Wake it: ${shortTitle}`}
                >
                  Wake it
                </button>
              </div>
            )}
            {/* Pull, not push: offered on the task itself once it has been
                put off repeatedly, never as a notification. */}
            {state === "moved" && (
              <div className="task-extra">
                <span>Moved {task.defer_count} times</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setStuckHelpTask(task);
                  }}
                >
                  What&apos;s in the way?
                </button>
              </div>
            )}
          </div>
        </m.div>
      </m.div>
    );
  },
  (prevProps, nextProps) => {
    // 1. Check simple properties passed directly to the card
    if (prevProps.completing !== nextProps.completing) return false;

    // 2. Shallow check task fields
    const prevTask = prevProps.task;
    const nextTask = nextProps.task;

    if (!prevTask || !nextTask) return prevTask === nextTask;

    // Primitive comparisons
    if (
      prevTask.id !== nextTask.id ||
      prevTask.title !== nextTask.title ||
      prevTask.status !== nextTask.status ||
      prevTask.category !== nextTask.category ||
      prevTask.priority !== nextTask.priority ||
      prevTask.deadline !== nextTask.deadline ||
      prevTask.first_step !== nextTask.first_step ||
      prevTask.recurrence !== nextTask.recurrence ||
      prevTask.time_spent_minutes !== nextTask.time_spent_minutes ||
      prevTask.time_estimate !== nextTask.time_estimate ||
      prevTask.snoozed_until !== nextTask.snoozed_until ||
      prevTask.remind_at !== nextTask.remind_at ||
      prevTask.reminder_sent_at !== nextTask.reminder_sent_at ||
      // Stuck-task help: the link comes and goes with these.
      prevTask.defer_count !== nextTask.defer_count ||
      prevTask.first_deferred_at !== nextTask.first_deferred_at ||
      prevTask.stuck_dismissed_until !== nextTask.stuck_dismissed_until
    ) {
      return false;
    }

    // Reference/Shallow-array comparison of subtasks
    const prevSub = prevTask.subtasks;
    const nextSub = nextTask.subtasks;
    if (prevSub !== nextSub) {
      const prevList = readSubtasks(prevSub);
      const nextList = readSubtasks(nextSub);
      if (prevList.length !== nextList.length) return false;
      for (let i = 0; i < prevList.length; i++) {
        if (
          prevList[i].completed !== nextList[i].completed ||
          prevList[i].text !== nextList[i].text
        ) {
          return false;
        }
      }
    }

    return true;
  },
);

TaskCard.displayName = "TaskCard";
