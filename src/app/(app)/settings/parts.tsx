import { useId, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/** Rows that belong together, in one box, under a small heading. */
export function Group({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={title ? id : undefined}>
      {title && (
        <h3 id={id} className="panel-label">
          {title}
        </h3>
      )}
      <div className="panel-box">{children}</div>
    </section>
  );
}

/** A name, a few words about it, and its control on the right. */
export function Row({
  label,
  note,
  children,
}: {
  label: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="panel-row settings-row">
      <div className="min-w-0 flex-1">
        <b>{label}</b>
        {note && <small>{note}</small>}
      </div>
      {children}
    </div>
  );
}

const Knob = ({ on }: { on: boolean }) => (
  <span aria-hidden="true" className={cn("toggle-track", on && "on")}>
    <span className="toggle-thumb" />
  </span>
);

/** The whole row is the switch, so there is no small target to hit. */
export function SwitchRow({
  label,
  note,
  checked,
  onChange,
}: {
  label: string;
  note?: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  const id = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={note ? id : undefined}
      onClick={() => onChange(!checked)}
      className="panel-row settings-row"
    >
      <span className="min-w-0 flex-1">
        <b>{label}</b>
        {note && <small id={id}>{note}</small>}
      </span>
      <Knob on={checked} />
    </button>
  );
}

/** A switch on its own, for a row with more than one thing to press. */
export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="settings-switch"
    >
      <Knob on={checked} />
    </button>
  );
}

/** Steps through `values` with − and +. */
export function Stepper({
  label,
  value,
  values,
  format,
  onChange,
}: {
  label: string;
  value: number;
  /** In rising order. The value itself may lie between two of them. */
  values: readonly number[];
  format: (value: number) => string;
  onChange: (next: number) => void;
}) {
  const less = values.findLast((v) => v < value);
  const more = values.find((v) => v > value);
  return (
    <div role="group" aria-label={label} className="settings-stepper">
      <button
        type="button"
        aria-label={`${label}: less`}
        disabled={less === undefined}
        onClick={() => less !== undefined && onChange(less)}
      >
        <Minus aria-hidden="true" />
      </button>
      <output aria-live="polite">{format(value)}</output>
      <button
        type="button"
        aria-label={`${label}: more`}
        disabled={more === undefined}
        onClick={() => more !== undefined && onChange(more)}
      >
        <Plus aria-hidden="true" />
      </button>
    </div>
  );
}
