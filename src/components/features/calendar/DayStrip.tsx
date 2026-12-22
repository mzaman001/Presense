"use client";

import { m } from "framer-motion";
import { format, isSameDay, isToday } from "date-fns";

/**
 * The week's seven days under their mountains. One name for each button:
 * the letters and number you see are part of it ("Tuesday 22 December").
 */
export function DayStrip({
  days,
  selected,
  onSelect,
  countOn,
}: {
  days: Date[];
  selected?: Date;
  onSelect: (day: Date) => void;
  countOn: (day: Date) => number;
}) {
  return (
    <div role="group" aria-label="Days this week" className="cal-days">
      {days.map((day) => {
        const isSelected = !!selected && isSameDay(day, selected);
        const count = countOn(day);
        return (
          <button
            key={day.toISOString()}
            type="button"
            onClick={() => onSelect(day)}
            aria-pressed={selected ? isSelected : undefined}
            aria-current={isToday(day) ? "date" : undefined}
            className="cal-day"
          >
            {isSelected && (
              <m.span
                layoutId="cal-day-ground"
                aria-hidden="true"
                className="cal-day-ground"
                transition={{ type: "spring", stiffness: 520, damping: 46 }}
              />
            )}
            <span aria-hidden="true" className="relative">
              <span className="md:hidden">{format(day, "EEEEE")}</span>
              <span className="max-md:hidden">{format(day, "EEE")}</span>
            </span>
            <span className="cal-day-number relative">
              <span className="sr-only">{format(day, "EEEE")}</span>{" "}
              {format(day, "d")}{" "}
              <span className="sr-only">
                {format(day, "MMMM")}
                {count > 0 && `, ${count} task${count === 1 ? "" : "s"}`}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
