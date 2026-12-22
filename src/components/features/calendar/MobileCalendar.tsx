"use client";

import React, { useMemo } from "react";
import { m } from "framer-motion";
import { DayStrip } from "./DayStrip";
import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { Plus } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { categoryInk } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/calendar";
import { isDateOnly } from "@/lib/date-only";

type SubView = "day" | "week" | "month";

interface MobileCalendarProps {
  subView: SubView;
  currentDate: Date;
  onSelectDate: (date: Date) => void;
  tasks: Task[];
  onEditTask: (task: Task) => void;
  onCreateTaskAt?: (deadline: Date) => void;
  /** Range and category choices, between the days and what they hold. */
  controls?: React.ReactNode;
}

const WEEK_OPTS = { weekStartsOn: 1 as const };

const isAllDay = isDateOnly;
const sectionId = (day: Date) => `cal-${format(day, "yyyy-MM-dd")}`;

/**
 * The phone calendar. The desktop week/month grids need 700–800px, so on a
 * phone they were replaced by a forced single-day hour grid with no way to
 * switch. This is the pattern phone calendars use instead:
 *
 *  - Day:   a strip of the week's days to hop between, and that day's
 *           agenda.
 *  - Week:  the same strip, and the whole week as a day-by-day agenda.
 *  - Month: a compact month grid with a dot per task; the selected day's
 *           agenda sits under it.
 */
export function MobileCalendar({
  subView,
  currentDate,
  onSelectDate,
  tasks,
  onEditTask,
  onCreateTaskAt,
  controls,
}: MobileCalendarProps) {
  const categoryColors = useAppStore((s) => s.userSettings?.do_category_colors);

  // Index once: yyyy-MM-dd → tasks sorted by time (all-day first).
  const byDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.deadline) continue;
      const key = format(parseISO(t.deadline), "yyyy-MM-dd");
      const list = map.get(key);
      if (list) list.push(t);
      else map.set(key, [t]);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          parseISO(a.deadline!).getTime() - parseISO(b.deadline!).getTime(),
      );
    }
    return map;
  }, [tasks]);

  const tasksOn = (day: Date) => byDay.get(format(day, "yyyy-MM-dd")) ?? [];
  const colorOf = (t: Task) => categoryInk(t.category, categoryColors);

  const weekDays = eachDayOfInterval({
    start: startOfWeek(currentDate, WEEK_OPTS),
    end: endOfWeek(currentDate, WEEK_OPTS),
  });

  return (
    <div className="space-y-5">
      {subView === "month" ? (
        <MonthGrid
          currentDate={currentDate}
          onSelect={onSelectDate}
          tasksOn={tasksOn}
          colorOf={colorOf}
        />
      ) : (
        <DayStrip
          days={weekDays}
          selected={currentDate}
          onSelect={(day) => {
            onSelectDate(day);
            // The whole week is listed below: go to that day in it.
            if (subView === "week")
              document
                .getElementById(sectionId(day))
                ?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
          countOn={(day) => tasksOn(day).length}
        />
      )}
      {controls}

      {subView === "week" ? (
        <div className="space-y-5">
          {weekDays.map((day) => (
            <DayAgenda
              key={day.toISOString()}
              day={day}
              tasks={tasksOn(day)}
              colorOf={colorOf}
              onEditTask={onEditTask}
              onCreateTaskAt={onCreateTaskAt}
              compact
            />
          ))}
        </div>
      ) : (
        <DayAgenda
          day={currentDate}
          tasks={tasksOn(currentDate)}
          colorOf={colorOf}
          onEditTask={onEditTask}
          onCreateTaskAt={onCreateTaskAt}
        />
      )}
    </div>
  );
}

function MonthGrid({
  currentDate,
  onSelect,
  tasksOn,
  colorOf,
}: {
  currentDate: Date;
  onSelect: (d: Date) => void;
  tasksOn: (d: Date) => Task[];
  colorOf: (t: Task) => string;
}) {
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(currentDate), WEEK_OPTS),
    end: endOfWeek(endOfMonth(currentDate), WEEK_OPTS),
  });
  const weekdayLetters = days.slice(0, 7).map((d) => format(d, "EEEEE"));

  return (
    <div>
      <div aria-hidden="true" className="grid grid-cols-7 pb-1">
        {weekdayLetters.map((l, i) => (
          <span
            key={i}
            className="text-ui py-1 text-center text-[var(--text-2)]"
          >
            {l}
          </span>
        ))}
      </div>
      <div
        role="group"
        aria-label={format(currentDate, "MMMM yyyy")}
        className="grid grid-cols-7"
      >
        {days.map((day) => {
          const inMonth = isSameMonth(day, currentDate);
          const isSelected = isSameDay(day, currentDate);
          const dayTasks = tasksOn(day);
          return (
            <button
              key={day.toISOString()}
              type="button"
              onClick={() => onSelect(day)}
              aria-pressed={isSelected}
              aria-current={isToday(day) ? "date" : undefined}
              className="flex h-12 flex-col items-center justify-start gap-0.5 rounded-[var(--radius-sm)] pt-1 active:bg-[var(--surface-hover)]"
            >
              <span
                className={cn(
                  "relative flex size-8 items-center justify-center rounded-full text-[length:var(--text-body-lg)] tabular-nums",
                  isSelected
                    ? "font-semibold text-[var(--text-on-accent)]"
                    : isToday(day)
                      ? "font-semibold text-[var(--accent-text)]"
                      : inMonth
                        ? "text-[var(--text-1)]"
                        : "text-[var(--text-3)]",
                )}
              >
                {isSelected && (
                  <m.span
                    layoutId="mobile-cal-month-day"
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[var(--accent)]"
                    transition={{ type: "spring", stiffness: 520, damping: 46 }}
                  />
                )}
                <span className="relative">
                  <span className="sr-only">{format(day, "EEEE")}</span>{" "}
                  {format(day, "d")}{" "}
                  <span className="sr-only">
                    {format(day, "MMMM")}
                    {dayTasks.length > 0 &&
                      `, ${dayTasks.length} task${dayTasks.length === 1 ? "" : "s"}`}
                  </span>
                </span>
              </span>
              <span
                aria-hidden="true"
                className="flex h-1.5 items-center gap-0.5"
              >
                {dayTasks.slice(0, 3).map((t) => (
                  <span
                    key={t.id}
                    className="size-1.5 rounded-full"
                    style={{ background: colorOf(t) }}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DayAgenda({
  day,
  tasks,
  colorOf,
  onEditTask,
  onCreateTaskAt,
  compact,
}: {
  day: Date;
  tasks: Task[];
  colorOf: (t: Task) => string;
  onEditTask: (task: Task) => void;
  onCreateTaskAt?: (deadline: Date) => void;
  compact?: boolean;
}) {
  const heading = isToday(day)
    ? "Today"
    : isSameDay(day, addDays(new Date(), 1))
      ? "Tomorrow"
      : format(day, "EEEE");

  return (
    <section
      id={sectionId(day)}
      aria-label={format(day, "EEEE d MMMM")}
      className="scroll-mt-[calc(env(safe-area-inset-top,0px)+var(--mobile-top-bar-h)+var(--space-3))]"
    >
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="flex items-baseline gap-2">
          <span
            className={cn(
              "font-heading text-[length:var(--text-title-md)] font-medium",
              isToday(day)
                ? "text-[var(--accent-text)]"
                : "text-[var(--text-1)]",
            )}
          >
            {heading}
          </span>
          <span className="text-[length:var(--text-ui)] text-[var(--text-3)]">
            {format(day, "d MMM")}
          </span>
          {compact && tasks.length === 0 && (
            <span className="text-[length:var(--text-ui)] text-[var(--text-3)]">
              · Free
            </span>
          )}
        </h2>
        {onCreateTaskAt && (
          <button
            type="button"
            onClick={() => {
              const at = new Date(day);
              at.setHours(9, 0, 0, 0);
              onCreateTaskAt(at);
            }}
            aria-label={`Add a task on ${format(day, "EEEE d MMMM")}`}
            className="-mr-3 flex size-11 items-center justify-center rounded-full text-[var(--text-3)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-1)]"
          >
            <Plus aria-hidden="true" className="size-5" />
          </button>
        )}
      </div>

      {tasks.length === 0 ? (
        compact ? null : (
          <p className="text-body py-3 text-[var(--text-2)]">
            Nothing planned. Leave it that way if you like.
          </p>
        )
      ) : (
        <ul>
          {tasks.map((t) => {
            const d = parseISO(t.deadline!);
            return (
              <li key={t.id} className="border-b border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => onEditTask(t)}
                  className="flex min-h-14 w-full items-center gap-3 py-3 text-left transition-colors active:bg-[var(--surface-hover)]"
                >
                  <span className="text-ui w-[4.25rem] shrink-0 whitespace-nowrap text-[var(--text-2)] tabular-nums">
                    {isAllDay(d) ? "All day" : format(d, "h:mm a")}
                  </span>
                  <span
                    className={cn(
                      "line-clamp-2 min-w-0 flex-1 text-[length:var(--text-body-lg)] leading-snug font-medium text-[var(--text-1)]",
                      t.status === "done" &&
                        "text-[var(--text-3)] line-through",
                    )}
                  >
                    {t.title}
                  </span>
                  {t.category && (
                    <span
                      className="label-chip shrink-0 capitalize"
                      style={{ "--k": colorOf(t) } as React.CSSProperties}
                    >
                      <i aria-hidden="true" />
                      {t.category}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
