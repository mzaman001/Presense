"use client";

import type { CSSProperties } from "react";
import { m, AnimatePresence } from "framer-motion";
import { CloudSun, Minus, Plus, Redo2, Sun, Sunrise } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { useHaptics } from "@/hooks/useHaptics";
import { categoryInk } from "@/lib/constants";
import { formatMinutes } from "@/lib/format-minutes";
import type { Database } from "@/types/database.types";

type Item = Database["public"]["Tables"]["items"]["Row"];
export type TriageAction = "today" | "backlog" | "snooze";

const fmtMinutes = (minutes: number) => formatMinutes(minutes) ?? "0m";

const CHOICES: {
  action: TriageAction;
  label: string;
  icon: typeof Sun;
  color: string;
}[] = [
  { action: "today", label: "Today", icon: Sun, color: "var(--accent-text)" },
  {
    action: "snooze",
    label: "Tomorrow",
    icon: Sunrise,
    color: "var(--cat-work)",
  },
  {
    action: "backlog",
    label: "Someday",
    icon: CloudSun,
    color: "var(--cat-study)",
  },
];

/** One loose end and three places for it. It folds away once it has one. */
function TriageRow({
  task,
  onAction,
}: {
  task: Item;
  onAction: (id: string, action: TriageAction) => void;
}) {
  const isEarlier =
    task.status === "overdue" ||
    (task.deadline &&
      new Date(task.deadline) < new Date(new Date().setHours(0, 0, 0, 0)));

  return (
    <m.li
      layout="position"
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="overflow-hidden"
    >
      <div className="ritual-card">
        <p className="ritual-name">{task.title}</p>
        <p className="ritual-note">
          {/* Neutral on purpose: a red "Overdue" wall feeds the guilt that
              drives avoidance; this is just where it came from. */}
          {isEarlier ? "From an earlier day" : "In your inbox"}
          {task.deadline && (
            <>
              {" · "}
              {new Date(task.deadline).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })}
            </>
          )}
        </p>
        <div
          role="group"
          aria-label={`When will you do "${task.title}"?`}
          className="ritual-chips"
        >
          {CHOICES.map(({ action, label, icon: Icon, color }) => (
            <button
              key={action}
              type="button"
              onClick={() => onAction(task.id, action)}
              className="chip chip-k"
              style={{ "--k": color } as CSSProperties}
            >
              <Icon aria-hidden="true" className="size-4" strokeWidth={1.75} />
              {label}
            </button>
          ))}
        </div>
      </div>
    </m.li>
  );
}

export function SortStep({
  tasks,
  onAction,
}: {
  tasks: Item[];
  onAction: (id: string, action: TriageAction) => void;
}) {
  const haptics = useHaptics();
  if (tasks.length === 0) {
    return (
      <div className="ritual-empty">
        <h3>Nothing to sort.</h3>
        <p>Your inbox is clear and nothing is carried over.</p>
      </div>
    );
  }
  return (
    <section>
      <h3 className="ritual-heading">
        Loose ends <span>{tasks.length} to place</span>
      </h3>
      <ul>
        <AnimatePresence initial={false}>
          {tasks.map((task) => (
            <TriageRow
              key={task.id}
              task={task}
              onAction={(id, action) => {
                haptics.selection();
                onAction(id, action);
              }}
            />
          ))}
        </AnimatePresence>
      </ul>
      <p className="ritual-note hidden md:block">
        Press 1, 2 or 3 to place the top one.
      </p>
    </section>
  );
}

/**
 * Planned minutes against the time there is today, and how much time that
 * is. Being over is advice, not an alarm.
 */
function Workload({
  total,
  capacity,
  unestimated,
  onCapacity,
}: {
  total: number;
  capacity: number;
  /** Tasks with no estimate: the bar can't count them, so say so. */
  unestimated: number;
  onCapacity: (minutes: number) => void;
}) {
  const isOver = capacity > 0 && total > capacity;
  const filled = capacity > 0 ? Math.min(total / capacity, 1) : 0;
  return (
    <div className="ritual-load" data-over={isOver || undefined}>
      <div data-testid="workload-bar">
        <p className="ritual-load-total">
          <b>{fmtMinutes(total)}</b> <span>of {fmtMinutes(capacity)}</span>
        </p>
        <div className="ritual-load-bar">
          <i style={{ transform: `scaleX(${filled})` }} />
        </div>
        <p className="ritual-note" aria-live="polite">
          {isOver
            ? `That's ${fmtMinutes(total - capacity)} more than your day holds. Move something to tomorrow, or trim an estimate.`
            : capacity > 0 && total > 0
              ? `${fmtMinutes(capacity - total)} left over for the unexpected.`
              : null}
          {unestimated > 0 && (
            <>
              {isOver || (capacity > 0 && total > 0) ? " " : ""}
              {unestimated === 1
                ? "1 task has no estimate, so it isn't counted."
                : `${unestimated} tasks have no estimate, so they aren't counted.`}
            </>
          )}
        </p>
      </div>
      <div className="ritual-time">
        <span id="ritual-available">Time you have today</span>
        <div role="group" aria-labelledby="ritual-available">
          <button
            type="button"
            onClick={() => onCapacity(Math.max(0, capacity - 30))}
            disabled={capacity <= 0}
            aria-label="30 minutes less"
            className="ritual-round"
          >
            <Minus aria-hidden="true" className="size-4" />
          </button>
          <output aria-live="polite">{fmtMinutes(capacity)}</output>
          <button
            type="button"
            onClick={() => onCapacity(Math.min(16 * 60, capacity + 30))}
            aria-label="30 minutes more"
            className="ritual-round"
          >
            <Plus aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function ShapeStep({
  tasks,
  capacity,
  onCapacity,
  onEstimate,
  onTomorrow,
  firstUp,
  onFirstUp,
}: {
  tasks: Item[];
  capacity: number;
  onCapacity: (minutes: number) => void;
  onEstimate: (id: string, minutes: number) => void;
  onTomorrow: (id: string) => void;
  /** First run only: the task the day starts with, and choosing another. */
  firstUp?: string;
  onFirstUp?: (id: string) => void;
}) {
  const haptics = useHaptics();
  const colors = useAppStore((s) => s.userSettings?.do_category_colors);

  if (tasks.length === 0) {
    return (
      <div className="ritual-empty">
        <h3>Nothing planned for today.</h3>
        <p>
          Go back and choose &ldquo;Today&rdquo; for anything that matters, or
          start with an open day.
        </p>
      </div>
    );
  }

  return (
    <>
      <Workload
        total={tasks.reduce((sum, t) => sum + (t.time_estimate || 0), 0)}
        capacity={capacity}
        unestimated={tasks.filter((t) => !t.time_estimate).length}
        onCapacity={onCapacity}
      />
      <ul className="ritual-plan">
        {tasks.map((task) => {
          const isFirst = firstUp === task.id;
          const name = (
            <>
              <span className="ritual-name">{task.title}</span>
              {(isFirst || task.category) && (
                <span className="ritual-tags">
                  {isFirst && <span className="ritual-first">First up</span>}
                  {task.category && (
                    <span
                      className="ritual-tag"
                      style={
                        {
                          "--k": categoryInk(task.category, colors),
                        } as CSSProperties
                      }
                    >
                      {task.category}
                    </span>
                  )}
                </span>
              )}
            </>
          );
          return (
            <li key={task.id}>
              {onFirstUp ? (
                <button
                  type="button"
                  aria-pressed={isFirst}
                  onClick={() => {
                    haptics.selection();
                    onFirstUp(task.id);
                  }}
                  className="ritual-plan-name"
                >
                  {name}
                </button>
              ) : (
                <div className="ritual-plan-name">{name}</div>
              )}
              <label className="ritual-estimate">
                <span className="sr-only">
                  Estimate for {task.title}, in minutes
                </span>
                {/* The real saved value: a made-up default would show time
                    the total doesn't count. */}
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="5"
                  placeholder="—"
                  value={task.time_estimate ?? ""}
                  onChange={(e) =>
                    onEstimate(task.id, parseInt(e.target.value) || 0)
                  }
                />
                <span aria-hidden="true">min</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  haptics.selection();
                  onTomorrow(task.id);
                }}
                aria-label={`Move "${task.title}" to tomorrow`}
                title="Move to tomorrow"
                className="ritual-round ritual-round-quiet"
              >
                <Redo2 aria-hidden="true" className="size-[18px]" />
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
