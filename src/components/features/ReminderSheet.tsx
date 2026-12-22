"use client";

import { useMemo, type CSSProperties } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Hourglass, Moon, Play, Sunset } from "lucide-react";
import { toast } from "sonner";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase";
import { formatReminderTime, reminderPresets } from "@/lib/reminder-times";
import { updateTaskInCaches, type TaskRecord } from "@/lib/task-cache";
import { formatClockTime, formatWeekdayDate } from "@/lib/zoned-date";
import { categoryInk } from "@/lib/constants";
import { useAppStore } from "@/store/useAppStore";
import { friendlyError } from "@/lib/friendly-error";

const LATER_LOOK = {
  hour: { icon: Hourglass, color: "var(--cat-errand)" },
  evening: { icon: Sunset, color: "var(--cat-health)" },
  morning: { icon: Moon, color: "var(--cat-study)" },
};

/** "Due 2:00 PM", or just the day when no time was picked (23:59). */
function describeDue(at: Date) {
  const minutes = at.getHours() * 60 + at.getMinutes();
  if (minutes !== 0 && minutes !== 23 * 60 + 59)
    return `Due ${formatReminderTime(at, new Date(), dateZone())}`;
  return at.toDateString() === new Date().toDateString()
    ? "Due today"
    : `Due ${formatWeekdayDate(at)}`;
}

/** Named so the date reads the same way as on the task cards. */
const dateZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Where a tapped task reminder lands: the task and its first step, a way to
 * start, and "Later" at routine times. The notification itself has no
 * buttons on iPhone, so this screen is where the choice happens.
 *
 * "Later" moves the reminder and snoozes the task to the same time. The
 * snooze is what the items_track_deferral trigger counts, so a task put off
 * again and again gets the existing "What's in the way?" help on Do, never
 * a notification about it.
 */
export function ReminderSheet({
  task,
  onClose,
  onOpenTask,
  onDone,
}: {
  task: TaskRecord | null;
  onClose: () => void;
  onOpenTask: (task: TaskRecord) => void;
  onDone: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const supabase = useMemo(() => createClient(), []);
  const setActiveTimer = useAppStore((s) => s.setActiveTimer);
  const markMutation = useAppStore((s) => s.markMutation);
  const settings = useAppStore((s) => s.userSettings);

  if (!task) return null;
  const presets = reminderPresets(new Date(), settings);

  const start = () => {
    setActiveTimer({
      taskId: task.id,
      taskTitle: task.title,
      firstStep: task.first_step,
    });
    onClose();
  };

  const later = async (at: Date) => {
    const iso = at.toISOString();
    const patch = {
      remind_at: iso,
      snoozed_until: iso,
      reminder_sent_at: null,
    };
    const rollback = updateTaskInCaches(queryClient, task.id, patch);
    onClose();
    markMutation("items");
    const { error } = await supabase
      .from("items")
      .update({ remind_at: iso, snoozed_until: iso })
      .eq("id", task.id);
    if (error) {
      rollback();
      toast.error("Couldn't move the reminder", {
        description: friendlyError(error),
      });
      return;
    }
    toast.success(`Reminder moved to ${formatReminderTime(at)}`);
  };

  const about = task.time_estimate
    ? `about ${task.time_estimate} minutes`
    : null;
  const due = task.deadline ? describeDue(new Date(task.deadline)) : null;

  return (
    <Sheet
      isOpen
      onClose={onClose}
      title={task.title}
      subtitle={[due, about].filter(Boolean).join(", ") || "Your reminder"}
      footer={
        <>
          <Button
            variant="ghost"
            size="panel"
            className="-ml-2.5 md:-ml-4"
            onClick={() => {
              onClose();
              onOpenTask(task);
            }}
          >
            Open task
          </Button>
          <Button
            variant="ghost"
            size="panel"
            onClick={() => {
              onClose();
              onDone(task.id);
            }}
          >
            <Check aria-hidden="true" className="size-[18px]" />
            Already done
          </Button>
        </>
      }
    >
      <div className="panel-groups">
        {task.first_step && (
          <div className="panel-box">
            <div className="panel-row">
              <span
                className="icon-chip"
                style={
                  {
                    "--k": categoryInk(
                      task.category,
                      settings?.do_category_colors,
                    ),
                  } as CSSProperties
                }
              >
                <ArrowRight aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <small>First step</small>
                <b>{task.first_step}</b>
              </span>
            </div>
          </div>
        )}

        <Button
          className="!h-14 w-full !rounded-full !text-base !font-semibold"
          data-autofocus
          onClick={start}
        >
          <Play aria-hidden="true" className="size-[18px]" />
          Start now
        </Button>

        <div>
          <p className="panel-label">Or later</p>
          <div className="grid auto-cols-fr grid-flow-col gap-2">
            {presets.map((p) => {
              const { icon: LaterIcon, color } = LATER_LOOK[p.id];
              return (
                <button
                  key={p.id}
                  type="button"
                  className="panel-choice panel-choice-tall"
                  style={{ "--k": color } as CSSProperties}
                  onClick={() => void later(p.at)}
                >
                  <LaterIcon aria-hidden="true" />
                  {p.label}
                  <small>{formatClockTime(p.at)}</small>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
