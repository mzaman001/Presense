"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useSessionUser } from "@/components/providers/SessionProvider";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { Dropdown } from "@/components/ui/Dropdown";
import type { SavedSettings } from "@/hooks/useSavedSettings";
import { clearLocalAccountData } from "@/lib/local-account-data";
import { disablePush } from "@/lib/push";
import { createClient } from "@/lib/supabase";
import { deviceTimeZone } from "@/lib/zoned-date";
import { Group, Row, SwitchRow } from "./parts";

/**
 * "India Standard Time (GMT+5:30)". The readable name, not the IANA id:
 * browsers report old ids for some zones (Chromium says Asia/Calcutta for
 * India).
 */
function timezoneLabel(zone: string): string {
  try {
    const part = (timeZoneName: "longGeneric" | "shortOffset") =>
      new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName })
        .formatToParts(new Date())
        .find((p) => p.type === "timeZoneName")?.value;
    const name = part("longGeneric");
    const offset = part("shortOffset") ?? zone;
    return name && !name.startsWith("GMT") ? `${name} (${offset})` : offset;
  } catch {
    return zone;
  }
}

/** Every zone this browser knows, and the saved one if it doesn't. */
function TimezonePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (zone: string) => void;
}) {
  const options = useMemo(() => {
    const zones = Intl.supportedValuesOf("timeZone");
    return (zones.includes(value) ? zones : [value, ...zones]).map((zone) => ({
      value: zone,
      label: zone.replace(/_/g, " "),
    }));
  }, [value]);
  return (
    <Dropdown
      aria-label="Timezone"
      className="!w-[min(230px,50vw)] shrink-0"
      value={value}
      onChange={onChange}
      options={options}
    />
  );
}

export function AccountSection({ settings, update, flush }: SavedSettings) {
  const { id: userId, email } = useSessionUser();
  const supabase = useMemo(() => createClient(), []);
  const [deleting, setDeleting] = useState(false);
  const automatic = settings.timezone_auto !== false;
  const zone = settings.timezone;

  const signOut = async () => {
    await flush();
    clearLocalAccountData(userId, { keepUnsyncedCaptures: true });
    // While still signed in (RLS), so this device stops getting this
    // account's reminders.
    await disablePush(supabase);
    await supabase.auth.signOut();
    // A full page load, not a client navigation: it drops everything this
    // account left in memory, including the router's cached pages.
    window.location.replace("/login");
  };

  const deleteAccount = async () => {
    try {
      // The server route owns the whole deletion (the user's rows go with it
      // via ON DELETE CASCADE).
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmToken: email }),
      });
      if (!res.ok) {
        const { error } = await res.json();
        throw new Error(error || "Please try again.");
      }
      // Nothing of the deleted account stays on this device.
      clearLocalAccountData(userId, { keepUnsyncedCaptures: false });
      await disablePush(supabase);
      await supabase.auth.signOut();
      // The full load would wipe a toast, so the sign-in page says it.
      window.location.replace("/login?deleted=1");
    } catch (err) {
      toast.error("Couldn't delete your account", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    }
  };

  return (
    <>
      <Group title="Profile">
        <label className="panel-row settings-row">
          <b className="shrink-0">Display name</b>
          <input
            type="text"
            value={settings.display_name ?? ""}
            onChange={(e) => update({ display_name: e.target.value })}
            placeholder="Your name"
            autoComplete="given-name"
            maxLength={80}
            className="settings-name"
          />
        </label>
        <Row label="Email" note="From your Google account">
          <span className="settings-email">{email}</span>
        </Row>
      </Group>

      <Group title="Time">
        <SwitchRow
          label="Set timezone automatically"
          note={
            <>
              Follows this device
              {automatic && zone && (
                // The server and the browser can name a zone differently.
                <span suppressHydrationWarning>
                  . Now: {timezoneLabel(zone)}
                </span>
              )}
            </>
          }
          checked={automatic}
          onChange={(on) =>
            update(
              on
                ? { timezone_auto: true, timezone: deviceTimeZone() }
                : { timezone_auto: false },
            )
          }
        />
        {!automatic && (
          <Row label="Timezone" note="For due dates and reminders">
            <TimezonePicker
              value={zone || "UTC"}
              onChange={(timezone) => update({ timezone })}
            />
          </Row>
        )}
      </Group>

      <Group title="Leaving">
        <Row label="Sign out" note="On this device">
          <button type="button" className="chip" onClick={signOut}>
            Sign out
          </button>
        </Row>
        <Row label="Delete account" note="Everything goes, for good">
          <button
            type="button"
            className="chip chip-k settings-danger"
            onClick={() => setDeleting(true)}
          >
            Delete
          </button>
        </Row>
      </Group>

      <ConfirmModal
        isOpen={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={deleteAccount}
        title="Delete account"
        description="This will permanently delete all your data. This cannot be undone."
        confirmLabel="Delete account"
        inputRequired="DELETE"
        confirmDestructive
      />
    </>
  );
}
