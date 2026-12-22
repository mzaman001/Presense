"use client";

import React, { useState, useCallback } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  KeyboardSensor,
  closestCenter,
} from "@dnd-kit/core";
import { startOfWeek, parseISO } from "date-fns";
import { WeekView } from "./WeekView";
import { MonthView } from "./MonthView";
import { CalendarTaskChipOverlay } from "./CalendarTaskChip";
import { MobileCalendar } from "./MobileCalendar";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { createClient, safeMutate } from "@/lib/supabase";
import { useQueryClient } from "@tanstack/react-query";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "sonner";

import { Task } from "@/types/calendar";
import {
  localDate,
  localKey,
  stepDate,
  type CalendarSpan,
} from "@/lib/calendar-week";
import { dateOnlyDeadline } from "@/lib/date-only";

interface CalendarViewProps {
  tasks: Task[];
  onEditTask: (task: Task) => void;
  onCreateTaskAt?: (deadline: Date) => void;
  categoryFilter?: string;
  span: CalendarSpan;
  onSpan: (span: CalendarSpan) => void;
  /** The chosen day, at midnight. */
  date: Date;
  /** Null goes back to today. */
  onDate: (date: Date | null) => void;
  /** Day, Week or Month; the page shows it itself on wide screens. */
  spanControl?: React.ReactNode;
  filters?: React.ReactNode;
}

/** Parse the slot ID format `slot-YYYY-MM-DD-HH-MM` → Date */
function parseSlotId(id: string): Date | null {
  const parts = id.split("-");
  if (parts[0] !== "slot" || parts.length < 6) return null;
  const [, year, month, day, hour, minute] = parts;
  const d = new Date(
    parseInt(year),
    parseInt(month) - 1,
    parseInt(day),
    parseInt(hour),
    parseInt(minute),
    0,
    0,
  );
  return isNaN(d.getTime()) ? null : d;
}

/** Parse `allday-YYYY-MM-DD` → Date at midnight */
function parseAllDayId(id: string): Date | null {
  const parts = id.split("-");
  if (parts[0] !== "allday" || parts.length < 4) return null;
  const [, year, month, day] = parts;
  const d = new Date(
    parseInt(year),
    parseInt(month) - 1,
    parseInt(day),
    0,
    0,
    0,
    0,
  );
  return isNaN(d.getTime()) ? null : d;
}

/** Parse `date-YYYY-MM-DD` → Date at midnight (month view drop) */
function parseDateId(id: string): Date | null {
  const parts = id.split("-");
  if (parts[0] !== "date" || parts.length < 4) return null;
  const [, year, month, day] = parts;
  const d = new Date(
    parseInt(year),
    parseInt(month) - 1,
    parseInt(day),
    0,
    0,
    0,
    0,
  );
  return isNaN(d.getTime()) ? null : d;
}

export function CalendarView({
  tasks,
  onEditTask,
  onCreateTaskAt,
  categoryFilter,
  span,
  onSpan,
  date,
  onDate,
  spanControl,
  filters,
}: CalendarViewProps) {
  const supabase = React.useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  // Phones get their own agenda-style calendar (MobileCalendar) instead of
  // the 700–800px desktop grids — every sub-view works at every width now,
  // so nothing forces "day" any more.
  const isPhone = useMediaQuery("(max-width: 767px)");

  const filteredTasks = React.useMemo(() => {
    if (!categoryFilter || categoryFilter === "all") return tasks;
    return tasks.filter((t) => t.category === categoryFilter);
  }, [tasks, categoryFilter]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // require 8px movement before drag starts (prevents accidental drag on click)
      },
    }),
    useSensor(KeyboardSensor),
  );

  const weekStart = startOfWeek(date, { weekStartsOn: 1 }); // Monday
  const step = (by: 1 | -1) =>
    onDate(localDate(stepDate(localKey(date), span, by)));

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const task = tasks.find((t) => t.id === event.active.id);
      setActiveTask(task || null);
    },
    [tasks],
  );

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      setActiveTask(null);
      const { active, over } = event;
      if (!over || !active) return;

      const taskId = active.id as string;
      const dropId = over.id as string;
      const targetTask = tasks.find((t) => t.id === taskId);
      if (!targetTask) return;

      let newDeadline: Date | null = null;

      if (dropId.startsWith("slot-")) {
        newDeadline = parseSlotId(dropId);
      } else if (dropId.startsWith("allday-")) {
        const day = parseAllDayId(dropId);
        newDeadline = day ? dateOnlyDeadline(day) : null;
      } else if (dropId.startsWith("date-")) {
        // Month view drop: preserve time if task had a time, else midnight
        const targetDay = parseDateId(dropId);
        if (targetDay && targetTask.deadline) {
          const originalDate = parseISO(targetTask.deadline);
          newDeadline = new Date(
            targetDay.getFullYear(),
            targetDay.getMonth(),
            targetDay.getDate(),
            originalDate.getHours(),
            originalDate.getMinutes(),
            0,
            0,
          );
        } else if (targetDay) {
          // No time of its own: due at the end of that day, not 00:00.
          newDeadline = dateOnlyDeadline(targetDay);
        }
      }

      if (!newDeadline) return;

      const previousDeadline = targetTask.deadline;
      const newDeadlineISO = newDeadline.toISOString();

      // Optimistic update
      queryClient.setQueryData<Task[]>(["tasks"], (old) =>
        old?.map((t) =>
          t.id === taskId ? { ...t, deadline: newDeadlineISO } : t,
        ),
      );

      try {
        useAppStore.getState().markMutation("items");
        const { error } = await supabase
          .from("items")
          .update({ deadline: newDeadlineISO })
          .eq("id", taskId);

        if (error) throw error;

        toast.success("Task rescheduled", {
          action: {
            label: "Undo",
            onClick: async () => {
              queryClient.setQueryData<Task[]>(["tasks"], (old) =>
                old?.map((t) =>
                  t.id === taskId ? { ...t, deadline: previousDeadline } : t,
                ),
              );
              const { success } = await safeMutate(
                () =>
                  supabase
                    .from("items")
                    .update({ deadline: previousDeadline })
                    .eq("id", taskId),
                "Failed to undo reschedule",
              );
              if (!success) {
                queryClient.setQueryData<Task[]>(["tasks"], (old) =>
                  old?.map((t) =>
                    t.id === taskId ? { ...t, deadline: newDeadlineISO } : t,
                  ),
                );
                return;
              }
              toast.success("Reschedule undone");
            },
          },
          duration: 5000,
        });
      } catch (err: unknown) {
        // Rollback on error
        queryClient.setQueryData<Task[]>(["tasks"], (old) =>
          old?.map((t) =>
            t.id === taskId ? { ...t, deadline: previousDeadline } : t,
          ),
        );
        const message =
          err instanceof Error ? err.message : "Could not reschedule";
        toast.error("Failed to reschedule", { description: message });
      }
    },
    [tasks, queryClient, supabase],
  );

  return (
    <div
      className="flex min-h-0 flex-1 flex-col rounded-[var(--radius-md)]"
      aria-label="Calendar"
      role="group"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || event.defaultPrevented)
          return;
        if (event.key === "t") {
          event.preventDefault();
          onDate(null);
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          step(-1);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          step(1);
        }
      }}
    >
      {isPhone ? (
        <MobileCalendar
          subView={span}
          currentDate={date}
          onSelectDate={onDate}
          tasks={filteredTasks}
          onEditTask={onEditTask}
          onCreateTaskAt={onCreateTaskAt}
          controls={
            <div className="space-y-3">
              {spanControl}
              {filters}
            </div>
          }
        />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          {span === "month" ? (
            <MonthView
              currentMonth={date}
              tasks={filteredTasks}
              onEditTask={onEditTask}
              onCreateTaskAt={onCreateTaskAt}
            />
          ) : (
            <WeekView
              weekStart={weekStart}
              day={span === "day" ? date : undefined}
              onOpenDay={(day) => {
                onDate(day);
                if (span !== "day") onSpan("day");
              }}
              tasks={filteredTasks}
              onEditTask={onEditTask}
              onCreateTaskAt={onCreateTaskAt}
            />
          )}
          {/* Under the hours they also say what each colour is. */}
          {filters && <div className="mt-5">{filters}</div>}

          {/* Ghost overlay shown while dragging */}
          <DragOverlay dropAnimation={null}>
            {activeTask ? <CalendarTaskChipOverlay task={activeTask} /> : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}
