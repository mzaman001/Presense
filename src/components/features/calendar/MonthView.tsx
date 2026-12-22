"use client";

import React, { useMemo, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameDay,
  isSameMonth,
  isToday,
  parseISO,
} from "date-fns";
import { CalendarTaskChip } from "./CalendarTaskChip";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";

import { Task } from "@/types/calendar";
import { Icon as UiIcon } from "@/components/ui/Icon";

interface MonthViewProps {
  currentMonth: Date;
  tasks: Task[];
  onEditTask: (task: Task) => void;
  onCreateTaskAt?: (deadline: Date) => void;
}

const MAX_VISIBLE = 3;
const DAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function DroppableDay({
  id,
  children,
  className,
  onClick,
  style,
}: {
  id: string;
  children: React.ReactNode;
  className?: string;
  onClick: () => void;
  style?: React.CSSProperties;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      onClick={onClick}
      className={cn(
        "transition-colors",
        isOver && "bg-[var(--accent-dim)]/20",
        className,
      )}
      style={style}
    >
      {children}
    </div>
  );
}

/**
 * A day's number: adds a task that day, and the arrow keys move between days
 * from it. A button of its own beside the day's tasks, not a button around
 * them, which screen readers can't open.
 */
function DayNumber({
  day,
  dayIndex,
  count,
  className,
  onAdd,
}: {
  day: Date;
  dayIndex: number;
  count: number;
  className: string;
  onAdd: () => void;
}) {
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.defaultPrevented) return;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      const prevWeekIndex = dayIndex - 7;
      if (prevWeekIndex >= 0) {
        (
          document.querySelector(
            `[data-month-slot="${prevWeekIndex}"]`,
          ) as HTMLElement
        )?.focus();
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const nextWeekIndex = dayIndex + 7;
      (
        document.querySelector(
          `[data-month-slot="${nextWeekIndex}"]`,
        ) as HTMLElement
      )?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prevDay = dayIndex - 1;
      if (prevDay >= 0) {
        (
          document.querySelector(
            `[data-month-slot="${prevDay}"]`,
          ) as HTMLElement
        )?.focus();
      }
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      const nextDay = dayIndex + 1;
      (
        document.querySelector(`[data-month-slot="${nextDay}"]`) as HTMLElement
      )?.focus();
    }
  };

  return (
    <button
      type="button"
      data-month-slot={dayIndex}
      aria-label={`Calendar day ${format(day, "EEEE, MMMM d, yyyy")}, ${count} task${count === 1 ? "" : "s"}`}
      onClick={(e) => {
        e.stopPropagation();
        onAdd();
      }}
      onKeyDown={handleKeyDown}
      className={cn(
        "font-heading mb-1 block min-w-7 rounded-[var(--radius-sm)] px-1 text-left text-[1.1875rem] leading-7",
        className,
      )}
    >
      {format(day, "d")}
    </button>
  );
}

function DayPopover({
  date,
  tasks,
  onClose,
  onEditTask,
  isBottomRow,
}: {
  date: Date;
  tasks: Task[];
  onClose: () => void;
  onEditTask: (task: Task) => void;
  isBottomRow?: boolean;
}) {
  const popoverRef = React.useRef<HTMLDivElement>(null);

  // Close the popover when Escape is pressed from within it.
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      (popoverRef.current?.previousElementSibling as HTMLElement)?.focus();
    }
  };

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Tasks for ${format(date, "EEEE, MMMM d")}`}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={handleKeyDown}
      className={cn(
        "absolute left-0 z-50 w-64 cursor-default space-y-1.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 shadow-[var(--shadow-card)]",
        isBottomRow ? "bottom-full mb-1" : "top-full mt-1",
      )}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-body font-medium text-[var(--text-1)]">
          {format(date, "EEEE, MMMM d")}
        </span>
        <button
          onClick={onClose}
          aria-label="Close day tasks"
          className="-mr-1.5 flex size-9 items-center justify-center rounded-full text-[var(--text-3)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-1)]"
        >
          <UiIcon size={14} icon={X} />
        </button>
      </div>
      {tasks.map((t) => (
        <CalendarTaskChip
          key={t.id}
          task={t}
          variant="month"
          onEdit={(task) => {
            onClose();
            onEditTask(task);
          }}
        />
      ))}
    </div>
  );
}

export function MonthView({
  currentMonth,
  tasks,
  onEditTask,
  onCreateTaskAt,
}: MonthViewProps) {
  const [popoverDay, setPopoverDay] = useState<Date | null>(null);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const startDate = startOfWeek(monthStart, { weekStartsOn: 1 }); // Monday
  const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });

  const allDays = eachDayOfInterval({ start: startDate, end: endDate });

  // PERF-16: index tasks by their deadline day once per render instead of
  // scanning the full list + parsing the deadline for every grid cell
  // (~42 cells per render, re-run on every popoverDay change).
  const tasksByDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.deadline) continue;
      const key = format(parseISO(t.deadline), "yyyy-MM-dd");
      const list = map.get(key);
      if (list) list.push(t);
      else map.set(key, [t]);
    }
    return map;
  }, [tasks]);

  function getTasksForDay(day: Date) {
    return tasksByDay.get(format(day, "yyyy-MM-dd")) ?? [];
  }

  const handleDayClick = (day: Date, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (onCreateTaskAt) {
      const d = new Date(day);
      d.setHours(9, 0, 0, 0); // Default to 9am in Month view
      onCreateTaskAt(d);
    }
  };

  const gridTemplateColumns = "repeat(7, minmax(0, 1fr))";

  return (
    <div>
      <div
        className="grid"
        style={{
          gridTemplateColumns,
          gridTemplateRows: `auto repeat(${Math.ceil(allDays.length / 7)}, minmax(112px, auto))`,
        }}
      >
        {/* HEADERS */}
        {DAY_HEADERS.map((d, i) => (
          <div
            key={d}
            className="text-ui border-b border-[var(--border-subtle)] py-2.5 text-center text-[var(--text-2)]"
            style={{ gridColumn: i + 1, gridRow: 1 }}
          >
            {d}
          </div>
        ))}

        {/* CELLS */}
        {allDays.map((day, index) => {
          const dayTasks = getTasksForDay(day);
          const visible = dayTasks.slice(0, MAX_VISIBLE);
          const overflow = dayTasks.length - MAX_VISIBLE;
          const isCurrentMonth = isSameMonth(day, currentMonth);
          const today = isToday(day);
          const isPopoverOpen = popoverDay && isSameDay(popoverDay, day);
          const isBottomRow = Math.floor(index / 7) >= 4;

          const col = (index % 7) + 1;
          const row = Math.floor(index / 7) + 2;

          return (
            <DroppableDay
              key={day.toISOString()}
              id={`date-${format(day, "yyyy-MM-dd")}`}
              onClick={() => handleDayClick(day)}
              className={cn(
                "relative min-w-0 cursor-pointer border-r border-b border-[var(--border-subtle)] p-1.5 hover:bg-[var(--surface-hover)]",
                today && "bg-[var(--accent)]/[0.04]",
                col === 7 && "border-r-0",
              )}
              style={{ gridColumn: col, gridRow: row }}
            >
              <DayNumber
                day={day}
                dayIndex={index}
                count={dayTasks.length}
                onAdd={() => handleDayClick(day)}
                className={
                  today
                    ? "font-medium text-[var(--accent-text)]"
                    : isCurrentMonth
                      ? "text-[var(--text-1)]"
                      : "text-[var(--text-3)]"
                }
              />

              <div className="space-y-0.5">
                {visible.map((task) => (
                  <CalendarTaskChip
                    key={task.id}
                    task={task}
                    variant="month"
                    onEdit={onEditTask}
                  />
                ))}
                {overflow > 0 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setPopoverDay(
                        isSameDay(day, popoverDay ?? new Date(0)) ? null : day,
                      );
                    }}
                    aria-label={`+${overflow} more, show all ${dayTasks.length} tasks for ${format(day, "MMMM d")}`}
                    aria-expanded={!!isPopoverOpen}
                    className="text-ui w-full rounded px-2 py-1 text-left font-medium text-[var(--accent-text)] hover:underline focus-visible:bg-[var(--surface-active)] focus-visible:outline-none"
                  >
                    +{overflow} more
                  </button>
                )}
              </div>

              {isPopoverOpen && (
                <DayPopover
                  date={day}
                  tasks={dayTasks}
                  onClose={() => setPopoverDay(null)}
                  onEditTask={onEditTask}
                  isBottomRow={isBottomRow}
                />
              )}
            </DroppableDay>
          );
        })}
      </div>
    </div>
  );
}
