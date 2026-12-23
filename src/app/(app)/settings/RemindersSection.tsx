"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { Check, MoonStar, Sunrise } from "lucide-react";
import type { SavedSettings } from "@/hooks/useSavedSettings";
import { DEFAULT_NUDGE_TIME, DEFAULT_SHUTDOWN_TIME } from "@/lib/constants";
import { isStandalone } from "@/lib/platform";
import { disablePush, enablePush, sendTestPush } from "@/lib/push";
import {
  getReminderAvailability,
  REMINDERS_ELSEWHERE,
  requestReminderPermission,
  unblockSteps,
} from "@/lib/reminders";
import { createClient } from "@/lib/supabase";
import { Group, Row, Switch } from "./parts";
import { clockLabel } from "./RitualSection";

/** Permission can change outside the app (site settings, Android app info). */
function onPermissionChange(notify: () => void) {
  let status: PermissionStatus | null = null;
  navigator.permissions
    ?.query({ name: "notifications" as PermissionName })
    .then((s) => {
      status = s;
      s.onchange = notify;
    })
    .catch(() => {});
  window.addEventListener("focus", notify);
  document.addEventListener("visibilitychange", notify);
  return () => {
    if (status) status.onchange = null;
    window.removeEventListener("focus", notify);
    document.removeEventListener("visibilitychange", notify);
  };
}

type DeviceStatus = "idle" | "checking" | "ready" | "failed";

/**
 * The switch reads as on only when reminders can actually arrive here, and
 * turning it on is what asks the browser: the permission prompt has to come
 * from a tap, never from a timer. On, this device subscribes to Web Push;
 * off, it unsubscribes (other devices follow on their next open).
 *
 * The row never hides its control. Blocked, it says how to unblock on this
 * kind of device and offers "Check again", and it notices by itself when
 * permission changes (e.g. after a trip to the browser's site settings).
 */
function RemindersRow({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (next: boolean) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  // Only the browser knows, so the server draws the row without a control.
  const availability = useSyncExternalStore(
    onPermissionChange,
    getReminderAvailability,
    () => null,
  );
  // Not every browser announces the answer to its own prompt.
  const [, reread] = useReducer((n: number) => n + 1, 0);
  const [device, setDevice] = useState<DeviceStatus>("idle");
  const [test, setTest] = useState({ sending: false, note: "" });
  const on = enabled && availability === "granted";

  const register = useCallback(async () => {
    setDevice("checking");
    const result = await enablePush(supabase);
    setDevice(result === "subscribed" ? "ready" : "failed");
  }, [supabase]);

  // Whenever they become on (a tap, or opening this with them on already).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (on && device === "idle") void register();
  }, [on, device, register]);

  const turnOn = () => {
    const current = getReminderAvailability();
    if (current === "granted") {
      onChange(true);
      return;
    }
    reread();
    if (current !== "default") return;
    // Called synchronously inside the tap, before any await.
    void requestReminderPermission().then((answer) => {
      reread();
      if (answer === "granted") onChange(true);
    });
  };

  const turnOff = () => {
    onChange(false);
    setDevice("idle");
    setTest({ sending: false, note: "" });
    void disablePush(supabase);
  };

  const sendTest = async () => {
    setTest({ sending: true, note: "" });
    const result = await sendTestPush(supabase);
    setTest({
      sending: false,
      note: result.ok
        ? result.sent > 0
          ? "Sent. It should arrive in a few seconds."
          : "The push service didn't accept it. Switch Reminders off and on."
        : result.message,
    });
  };

  const failed = on && device === "failed";
  const note =
    availability === "denied"
      ? unblockSteps(navigator.userAgent, isStandalone())
      : availability === "needs-home-screen" || availability === "unsupported"
        ? REMINDERS_ELSEWHERE[availability]
        : failed
          ? "Couldn't register this device for reminders. Tap Check again, or switch Reminders off and on."
          : on
            ? device === "ready"
              ? "On for this device."
              : "Checking this device…"
            : "They arrive even when Presense is closed.";

  return (
    <>
      <Row label="Reminders" note={note}>
        {availability === "denied" || failed ? (
          <button
            type="button"
            className="chip"
            onClick={() => {
              setDevice("idle");
              turnOn();
            }}
          >
            Check again
          </button>
        ) : (
          (availability === "default" || availability === "granted") && (
            <Switch
              label="Reminders"
              checked={on}
              onChange={(next) => (next ? turnOn() : turnOff())}
            />
          )
        )}
      </Row>
      {on && device === "ready" && (
        <Row
          label="See one arrive"
          note={
            <span role="status">
              {test.note || "Sends a notification to your devices"}
            </span>
          }
        >
          <button
            type="button"
            className="chip"
            disabled={test.sending}
            onClick={() => void sendTest()}
          >
            {test.sending ? "Sending…" : "Send a test"}
          </button>
        </Row>
      )}
    </>
  );
}

export function RemindersSection({ settings, update }: SavedSettings) {
  const at = (time: string | null | undefined, fallback: string) =>
    `At ${clockLabel(time || fallback)}, unless it’s done`;
  const kinds = [
    {
      icon: Check,
      color: "var(--accent-text)",
      label: "Tasks with “Remind me”",
      note: "At the time you picked",
    },
    {
      icon: Sunrise,
      color: "var(--cat-errand)",
      label: "Morning planning",
      note: at(settings.nudge_time, DEFAULT_NUDGE_TIME),
    },
    {
      icon: MoonStar,
      color: "var(--cat-study)",
      label: "Evening review",
      note: at(settings.shutdown_time, DEFAULT_SHUTDOWN_TIME),
    },
  ];
  return (
    <>
      <Group>
        <RemindersRow
          enabled={settings.notifications_enabled !== false}
          onChange={(notifications_enabled) =>
            update({ notifications_enabled })
          }
        />
      </Group>
      <Group title="What you’ll hear about">
        {kinds.map(({ icon: Icon, color, label, note }) => (
          <div key={label} className="panel-row settings-row">
            <span
              aria-hidden="true"
              className="icon-chip"
              style={{ "--k": color } as CSSProperties}
            >
              <Icon />
            </span>
            <div className="min-w-0 flex-1">
              <b>{label}</b>
              <small>{note}</small>
            </div>
          </div>
        ))}
      </Group>
    </>
  );
}
