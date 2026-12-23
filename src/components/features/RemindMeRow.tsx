"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Bell } from "lucide-react";
import { Popover } from "@/components/ui/Popover";
import { isStandalone } from "@/lib/platform";
import {
  getReminderAvailability,
  REMINDERS_ELSEWHERE,
  unblockSteps,
} from "@/lib/reminders";
import { announceReminderResult, turnOnReminders } from "@/lib/reminder-optin";
import { formatReminderTime, reminderPresets } from "@/lib/reminder-times";
import type { UserSettings } from "@/store/useAppStore";

const INPUT_FORMAT = "yyyy-MM-dd'T'HH:mm";

/**
 * "Remind me" on a task: opt-in, at a time the user picks. Nothing here
 * looks at the due date; a reminder is about when to start.
 *
 * `value` is a datetime-local string, or "" for no reminder.
 */
export function RemindMeRow({
  value,
  onChange,
  settings,
}: {
  value: string;
  onChange: (next: string) => void;
  settings: UserSettings | undefined;
}) {
  const [explain, setExplain] = useState(false);
  const now = new Date();
  const presets = reminderPresets(now, settings);
  const chosen = value ? new Date(value) : null;
  // Whether a reminder can reach this device at all, so setting one is
  // never a silent promise.
  const availability = getReminderAvailability();
  const reachable =
    availability === "granted" && settings?.notifications_enabled !== false;
  // Where the browser can still ask (or already allows), turn them on right
  // here. Blocked or unsupported: say how to fix it, without leaving the task.
  const canTurnOnHere =
    availability === "default" || availability === "granted";

  return (
    <Popover
      block
      trigger={
        <button type="button" className="panel-row">
          <Bell aria-hidden="true" />
          <span className="flex-1">Remind me</span>
          <span className={chosen ? "font-medium" : "text-[var(--text-2)]"}>
            {chosen ? formatReminderTime(chosen, now) : "Off"}
          </span>
        </button>
      }
      content={
        <div className="w-[min(320px,calc(100vw-32px))] space-y-3 p-3">
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                className="chip chip-sm"
                aria-pressed={value === format(p.at, INPUT_FORMAT)}
                onClick={() => onChange(format(p.at, INPUT_FORMAT))}
              >
                {p.label}
              </button>
            ))}
            {chosen && (
              <button
                type="button"
                className="chip chip-sm"
                onClick={() => onChange("")}
              >
                No reminder
              </button>
            )}
          </div>
          <div>
            <label className="field-label" htmlFor="remind-at">
              Remind me at
            </label>
            <input
              id="remind-at"
              type="datetime-local"
              value={value}
              min={format(now, INPUT_FORMAT)}
              onChange={(e) => onChange(e.target.value)}
              className="input !px-2.5 !py-2 !text-[length:var(--text-ui)]"
            />
          </div>
          {!reachable && (
            <p className="text-[length:var(--text-meta)] text-[var(--text-3)]">
              Reminders are off on this device.{" "}
              <button
                type="button"
                className="font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                onClick={() => {
                  if (canTurnOnHere) {
                    void turnOnReminders("task").then(announceReminderResult);
                  } else {
                    setExplain(true);
                  }
                }}
              >
                Turn them on
              </button>
              {explain && !canTurnOnHere && (
                <span role="status" className="mt-2 block text-[var(--text-2)]">
                  {availability === "denied"
                    ? unblockSteps(navigator.userAgent, isStandalone())
                    : REMINDERS_ELSEWHERE[availability]}
                </span>
              )}
            </p>
          )}
        </div>
      }
    />
  );
}
