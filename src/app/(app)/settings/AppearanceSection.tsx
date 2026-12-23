"use client";

import type { SavedSettings } from "@/hooks/useSavedSettings";
import { normalizeColorMode } from "@/lib/theme";
import { Group, SwitchRow } from "./parts";

const SKIES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

export function AppearanceSection({ settings, update }: SavedSettings) {
  const mode = normalizeColorMode(settings.color_mode);
  return (
    <>
      <fieldset className="settings-skies">
        <legend className="sr-only">Theme</legend>
        {SKIES.map(({ value, label }) => (
          <label key={value} className="settings-sky">
            <input
              type="radio"
              name="color_mode"
              value={value}
              checked={mode === value}
              onChange={() => update({ color_mode: value })}
              className="sr-only"
            />
            <span aria-hidden="true" className="settings-sky-art">
              {value !== "dark" && <i data-sky="light" />}
              {value !== "light" && <i data-sky="dark" />}
            </span>
            {label}
          </label>
        ))}
      </fieldset>
      <Group>
        <SwitchRow
          label="Reduce motion"
          note="Keep every page still"
          checked={Boolean(settings.reduce_motion)}
          onChange={(reduce_motion) => update({ reduce_motion })}
        />
        <SwitchRow
          label="Up next on Home"
          note="Show the next few tasks"
          checked={settings.daily_briefing !== false}
          onChange={(daily_briefing) => update({ daily_briefing })}
        />
      </Group>
    </>
  );
}
