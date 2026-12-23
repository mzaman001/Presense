"use client";

import { useState, type ReactNode } from "react";
import { m, AnimatePresence } from "framer-motion";
import { CalendarDays, Check, Sunrise, X } from "lucide-react";
import TextareaAutosize from "react-textarea-autosize";
import { MindSweepPrompt } from "@/components/features/MindSweep";
import { useHaptics } from "@/hooks/useHaptics";
import { formatMinutes } from "@/lib/format-minutes";
import type { Database } from "@/types/database.types";

type Item = Database["public"]["Tables"]["items"]["Row"];

/**
 * An evening leftover and three neutral choices: carry it, pick a day, or
 * let it go. Nothing is labelled overdue or failed.
 */
function StillOpenRow({
  title,
  onTomorrow,
  onPickDay,
  onDrop,
}: {
  title: string;
  onTomorrow: () => void;
  onPickDay: (day: string) => void;
  onDrop: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);

  return (
    <div className="ritual-card">
      <p className="ritual-name">{title}</p>
      <div
        role="group"
        aria-label={`What to do with "${title}"`}
        className="ritual-chips"
      >
        <button type="button" onClick={onTomorrow} className="chip">
          <Sunrise aria-hidden="true" className="size-4" />
          Tomorrow
        </button>
        {picking ? (
          <input
            type="date"
            autoFocus
            min={tomorrow.toLocaleDateString("en-CA")}
            aria-label={`Pick a day for "${title}"`}
            onChange={(e) => {
              if (e.target.value) onPickDay(e.target.value);
            }}
            onBlur={() => setPicking(false)}
            className="ritual-date"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="chip"
          >
            <CalendarDays aria-hidden="true" className="size-4" />
            Pick a day
          </button>
        )}
        <button type="button" onClick={onDrop} className="chip">
          <X aria-hidden="true" className="size-4" />
          Let it go
        </button>
      </div>
    </div>
  );
}

const SHOWN = 3;

/** A quiet list of names: the first few, and the rest on request. */
function Names({ items, mark }: { items: Item[]; mark: ReactNode }) {
  const [all, setAll] = useState(false);
  const rest = items.length - SHOWN;
  return (
    <ul className="ritual-names">
      {(all || rest <= 1 ? items : items.slice(0, SHOWN)).map((t) => (
        <li key={t.id}>
          {mark}
          <span>{t.title}</span>
        </li>
      ))}
      {!all && rest > 1 && (
        <li>
          <button type="button" onClick={() => setAll(true)}>
            Show {rest} more
          </button>
        </li>
      )}
    </ul>
  );
}

export function EveningReview({
  done,
  focusMinutes,
  open,
  tomorrow,
  hints,
  reflection,
  onReflection,
  onCarry,
  onDrop,
}: {
  done: Item[];
  focusMinutes: number;
  open: Item[];
  tomorrow: Item[];
  /** Memory joggers for "Anything else on your mind?". */
  hints: string[];
  reflection: string;
  onReflection: (text: string) => void;
  /** To tomorrow, or to a chosen day. */
  onCarry: (id: string, day?: string) => void;
  onDrop: (id: string) => void;
}) {
  const haptics = useHaptics();

  return (
    <div className="ritual-groups">
      <div>
        <div className="ritual-stats">
          <p>
            <b>{done.length}</b> finished today
          </p>
          <p>
            <b>{formatMinutes(focusMinutes) ?? "0m"}</b> focused
          </p>
        </div>
        {done.length > 0 && (
          <Names
            items={done}
            mark={
              <Check
                aria-hidden="true"
                className="size-4 text-[var(--ok)]"
                strokeWidth={2.25}
              />
            }
          />
        )}
      </div>

      {open.length > 0 && (
        <section>
          <h3 className="ritual-heading">
            Still open <span>{open.length} left</span>
          </h3>
          <ul>
            <AnimatePresence initial={false}>
              {open.map((t) => (
                <m.li
                  key={t.id}
                  layout="position"
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <StillOpenRow
                    title={t.title}
                    onTomorrow={() => {
                      haptics.selection();
                      onCarry(t.id);
                    }}
                    onPickDay={(day) => {
                      haptics.selection();
                      onCarry(t.id, day);
                    }}
                    onDrop={() => {
                      haptics.selection();
                      onDrop(t.id);
                    }}
                  />
                </m.li>
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}

      {tomorrow.length > 0 && (
        <section>
          <h3 className="ritual-heading">Waiting for tomorrow</h3>
          <Names
            items={tomorrow}
            mark={
              <Sunrise
                aria-hidden="true"
                className="size-4 text-[var(--text-2)]"
                strokeWidth={1.75}
              />
            }
          />
        </section>
      )}

      <section>
        <h3 className="ritual-heading">Anything else on your mind?</h3>
        <MindSweepPrompt
          prompt="Anything else on your mind?"
          hideLabel
          hint={`Maybe ${hints.join(", ")}…`}
          placeholder="Type it and press Enter"
        />
      </section>

      <div>
        <label htmlFor="ritual-reflection" className="ritual-heading">
          One line about today
        </label>
        <TextareaAutosize
          id="ritual-reflection"
          value={reflection}
          onChange={(e) => onReflection(e.target.value)}
          placeholder="What went well?"
          minRows={2}
          className="ritual-reflection"
        />
        <p className="ritual-note">
          Saved to today&apos;s Daily Note in Think.
        </p>
      </div>
    </div>
  );
}
