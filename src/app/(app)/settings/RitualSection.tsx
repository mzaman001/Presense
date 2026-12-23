"use client";

import { Dropdown } from "@/components/ui/Dropdown";
import { EVENING_HILLS, MORNING_HILLS } from "@/components/ui/place-drawings";
import type { SavedSettings } from "@/hooks/useSavedSettings";
import { DEFAULT_NUDGE_TIME, DEFAULT_SHUTDOWN_TIME } from "@/lib/constants";
import { Group, Row, Stepper } from "./parts";

/** "18:00" or "18:00:00" as "6:00 PM". */
export function clockLabel(time: string): string {
  const [h, m] = time.split(":");
  const hour = Number(h);
  return `${hour % 12 || 12}:${m} ${hour < 12 ? "AM" : "PM"}`;
}

const TIME_OPTIONS = Array.from({ length: 96 }, (_, i) => {
  const value = [Math.floor(i / 4), (i % 4) * 15]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return { value, label: clockLabel(value) };
});

const CAPACITY = Array.from({ length: 23 }, (_, i) => 60 + i * 30);
const hours = (minutes: number) =>
  `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60}` : ""}`;

function SkyCard({
  sky,
  title,
  time,
  hills,
  onChange,
}: {
  sky: "morning" | "evening";
  title: string;
  time: string;
  hills: string[];
  onChange: (time: string) => void;
}) {
  // Postgres sends "HH:MM:SS"; the options are "HH:MM".
  const value = time.slice(0, 5);
  return (
    <div className="settings-time" data-sky={sky}>
      <svg
        aria-hidden="true"
        viewBox="0 0 400 96"
        preserveAspectRatio="xMidYMax slice"
      >
        {hills.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
      <h3>{title}</h3>
      <p>{clockLabel(value)}</p>
      <Dropdown
        aria-label={`Change ${title.toLowerCase()} time`}
        value={value}
        onChange={onChange}
        options={TIME_OPTIONS}
        className="mt-auto !w-auto"
        trigger="Change"
        triggerClassName="settings-time-change"
      />
    </div>
  );
}

export function RitualSection({ settings, update }: SavedSettings) {
  return (
    <>
      <div className="settings-times">
        <SkyCard
          sky="morning"
          title="Morning planning"
          time={settings.nudge_time || DEFAULT_NUDGE_TIME}
          hills={MORNING_HILLS}
          onChange={(nudge_time) => update({ nudge_time })}
        />
        <SkyCard
          sky="evening"
          title="Evening review"
          time={settings.shutdown_time || DEFAULT_SHUTDOWN_TIME}
          hills={EVENING_HILLS}
          onChange={(shutdown_time) => update({ shutdown_time })}
        />
      </div>
      <Group>
        <Row label="Daily capacity" note="Hours for your own things">
          <Stepper
            label="Daily capacity"
            value={settings.daily_capacity_minutes || 240}
            values={CAPACITY}
            format={hours}
            onChange={(daily_capacity_minutes) =>
              update({ daily_capacity_minutes })
            }
          />
        </Row>
      </Group>
    </>
  );
}
