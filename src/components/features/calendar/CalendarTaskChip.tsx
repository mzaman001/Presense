"use client";

import React from "react";
import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { categoryInk } from "@/lib/constants";
import { format } from "date-fns";

import { Task } from "@/types/calendar";

interface CalendarTaskChipProps {
  task: Task;
  /** "week" is placed among the hours and shows its time. */
  variant: "week" | "month" | "allday";
  style?: React.CSSProperties;
  onEdit?: (task: Task) => void;
  isDragging?: boolean;
}

function getPriorityColor(priority: number | null | undefined): string {
  if (priority === 1) return "var(--priority-urgent)";
  if (priority === 2) return "var(--priority-high)";
  if (priority === 3) return "var(--priority-medium)";
  return "";
}

export function CalendarTaskChip({
  task,
  variant,
  style,
  onEdit,
  isDragging = false,
}: CalendarTaskChipProps) {
  const userSettings = useAppStore((s) => s.userSettings);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging: localDragging,
  } = useDraggable({
    id: task.id,
    data: { task },
  });

  const categoryColor = categoryInk(
    task.category,
    userSettings?.do_category_colors,
  );

  const priorityColor = getPriorityColor(task.priority);

  const draggableStyle = {
    transform: CSS.Translate.toString(transform),
    ...style,
  };

  const isBeingDragged = localDragging || isDragging;
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.defaultPrevented) return;
    if (event.key === "F2" && onEdit && !isBeingDragged) {
      event.preventDefault();
      event.stopPropagation();
      onEdit(task);
      return;
    }
    listeners?.onKeyDown?.(event);
  };
  const keyboardHint = onEdit
    ? "Click or press F2 to edit. Press Enter or Space to drag."
    : "Press Enter or Space to drag.";
  const timeLabel =
    variant === "week" && task.deadline
      ? format(new Date(task.deadline), "h:mm a")
      : null;
  // Room for a second line of title, or only for the title itself.
  const height = typeof style?.height === "number" ? style.height : 0;

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      role="button"
      tabIndex={0}
      aria-label={`Edit task: ${task.title}${timeLabel ? `, ${timeLabel}` : ""}`}
      aria-keyshortcuts={onEdit ? "F2" : undefined}
      title={keyboardHint}
      onClick={(e) => {
        e.stopPropagation();
        onEdit?.(task);
      }}
      onKeyDown={handleKeyDown}
      className={cn("cal-task", isBeingDragged && "opacity-30")}
      style={{ ...draggableStyle, "--k": categoryColor } as React.CSSProperties}
    >
      <div
        className={cn(
          "font-medium",
          height >= 58 ? "line-clamp-2" : "truncate",
        )}
      >
        {priorityColor && (
          <span
            aria-hidden="true"
            className="mr-1.5 inline-block size-1.5 rounded-full align-middle"
            style={{ backgroundColor: priorityColor }}
          />
        )}
        {task.title}
      </div>{" "}
      {timeLabel && height >= 40 && (
        <div className="truncate text-[var(--text-2)]">{timeLabel}</div>
      )}
    </div>
  );
}

/** Ghost overlay shown during drag across the whole DndContext */
export function CalendarTaskChipOverlay({ task }: { task: Task }) {
  const userSettings = useAppStore((s) => s.userSettings);
  const categoryColor = categoryInk(
    task.category,
    userSettings?.do_category_colors,
  );

  return (
    <div
      className="cal-task pointer-events-none w-40 scale-[1.03] shadow-[var(--shadow-card)]"
      style={{ "--k": categoryColor } as React.CSSProperties}
    >
      <div className="truncate font-medium">{task.title}</div>
    </div>
  );
}
