"use client";

import type { CSSProperties } from "react";
import type { SavedSettings } from "@/hooks/useSavedSettings";
import { Group, Row, Stepper, SwitchRow } from "./parts";

const minutes = (n: number) => `${n} min`;
const rounds = (n: number) => `${n} rounds`;

const PARTS = [
  { label: "Focus", color: "var(--accent)" },
  { label: "Short break", color: "var(--cat-personal)" },
  { label: "Long break", color: "var(--cat-study)" },
];

export function FocusSection({ settings, update }: SavedSettings) {
  const focus = settings.pomodoro_duration ?? 25;
  const short = settings.short_break_duration ?? 5;
  const long = settings.long_break_duration ?? 15;
  const every = settings.pomodoro_long_break_interval || 4;
  // Focus and a break, `every` times; the last break is the long one.
  const round = Array.from({ length: every }, (_, i) => [
    { part: 0, length: focus },
    i === every - 1 ? { part: 2, length: long } : { part: 1, length: short },
  ]).flat();

  return (
    <>
      <div>
        <div
          role="img"
          aria-label={`${every} focus sessions of ${focus} minutes with ${short}-minute breaks, then ${long} minutes off`}
          className="settings-round"
        >
          {round.map(({ part, length }, i) => (
            <i
              key={i}
              style={{ flexGrow: length, background: PARTS[part].color }}
            />
          ))}
        </div>
        <div aria-hidden="true" className="settings-legend">
          {PARTS.map(({ label, color }) => (
            <span key={label} style={{ "--k": color } as CSSProperties}>
              {label}
            </span>
          ))}
        </div>
      </div>
      <Group title="Lengths">
        <Row label="Focus">
          <Stepper
            label="Focus length"
            value={focus}
            values={[15, 20, 25, 30, 45, 60]}
            format={minutes}
            onChange={(pomodoro_duration) => update({ pomodoro_duration })}
          />
        </Row>
        <Row label="Short break">
          <Stepper
            label="Short break length"
            value={short}
            values={[3, 5, 10, 15]}
            format={minutes}
            onChange={(short_break_duration) =>
              update({ short_break_duration })
            }
          />
        </Row>
        <Row label="Long break">
          <Stepper
            label="Long break length"
            value={long}
            values={[15, 20, 30]}
            format={minutes}
            onChange={(long_break_duration) => update({ long_break_duration })}
          />
        </Row>
      </Group>
      <Group title="Rhythm">
        <Row label="Long break every">
          <Stepper
            label="Rounds before a long break"
            value={every}
            values={[2, 3, 4, 5]}
            format={rounds}
            onChange={(pomodoro_long_break_interval) =>
              update({ pomodoro_long_break_interval })
            }
          />
        </Row>
        <SwitchRow
          label="Start breaks automatically"
          checked={Boolean(settings.auto_start_breaks)}
          onChange={(auto_start_breaks) => update({ auto_start_breaks })}
        />
      </Group>
    </>
  );
}
