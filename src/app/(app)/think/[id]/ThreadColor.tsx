"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { THREAD_COLORS, threadInk } from "@/lib/thread-colors";

/** The thread's colour, and the small palette to change it. */
export function ThreadColor({
  color,
  onChange,
}: {
  color: string;
  onChange: (color: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(!open)}
        aria-label="Change thread colour"
        aria-expanded={open}
        className="think-act -ml-3 cursor-pointer"
      >
        <span className="thread-swatch" aria-hidden="true" />
      </button>
      {open && (
        <div className="thread-palette">
          {THREAD_COLORS.map(({ value, name }) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
                onChange(value);
              }}
              aria-label={`Use colour ${name}`}
              aria-pressed={color.toLowerCase() === value.toLowerCase()}
              className="think-act"
              style={{ "--k": threadInk(value) } as CSSProperties}
            >
              <span className="thread-swatch" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
