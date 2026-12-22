"use client";

import { useEffect, useRef, useState } from "react";
import TextareaAutosize from "react-textarea-autosize";
import { isUntitled } from "@/lib/think-threads";

/**
 * The title, written in place. It has its own copy while it's being typed,
 * so a refresh of the thread can't take a word away.
 */
export function ThreadTitle({
  title,
  isNew,
  onRename,
}: {
  title: string;
  /** Nothing written yet: start in the title. */
  isNew: boolean;
  /** Resolves to whether the name was kept. */
  onRename: (title: string) => Promise<boolean>;
}) {
  // An unnamed thread shows the question, not "Untitled Thread" to delete.
  const shown = isUntitled(title) ? "" : title;
  const [draft, setDraft] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  const startHere = useRef(isNew && shown === "");
  useEffect(() => {
    if (startHere.current) ref.current?.focus({ preventScroll: true });
  }, []);

  const keep = async () => {
    const next = draft?.replace(/\s+/g, " ").trim();
    if (next && next !== title) await onRename(next);
    setDraft(null);
  };

  return (
    <h1>
      <TextareaAutosize
        ref={ref}
        aria-label="Thread title"
        placeholder="What's the thought?"
        value={draft ?? shown}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={keep}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            setDraft(null);
          }
        }}
        minRows={1}
        rows={1}
        className="thread-title font-heading"
      />
    </h1>
  );
}
