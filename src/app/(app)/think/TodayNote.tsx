"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import TextareaAutosize from "react-textarea-autosize";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useUserId } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase";
import { friendlyError } from "@/lib/friendly-error";
import { countThoughts, dailyNoteTitle, thoughtsIn } from "@/lib/think-desk";
import { addToDailyNote, type Thread } from "@/lib/think-threads";
import { formatLongDate } from "@/lib/zoned-date";
import type { Clock } from "@/lib/do-buckets";

/** Today's page of the journal: write a line without opening anything. */
export function TodayNote({
  note,
  clock,
  onOpen,
}: {
  /** Today's daily note, once it has been started. */
  note: Thread | undefined;
  clock: Clock;
  onOpen: (note: Thread) => void;
}) {
  const userId = useUserId();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const headingId = useId();
  const [line, setLine] = useState("");
  const [saving, setSaving] = useState(false);
  const today = new Date(clock.now);
  const lines = note ? thoughtsIn(note) : [];

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    const text = line.trim();
    if (!text || saving) return;
    setSaving(true);
    try {
      await addToDailyNote(
        supabase,
        userId,
        dailyNoteTitle(new Date(), clock.timeZone),
        text,
      );
      await queryClient.invalidateQueries({ queryKey: ["threads"] });
      // Unless the next line is already being typed.
      setLine((now) => (now.trim() === text ? "" : now));
    } catch (error) {
      toast.error("Couldn't save that", { description: friendlyError(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={save}
      aria-labelledby={headingId}
      className="think-card think-note"
    >
      <p className="think-eyebrow">Today&apos;s note</p>
      <h2 id={headingId} className="think-card-title font-heading">
        {formatLongDate(today, clock.timeZone)}
      </h2>
      {lines.slice(-2).map((entry) => (
        <p key={entry.created_at} className="think-note-line font-heading">
          {entry.text}
        </p>
      ))}
      <TextareaAutosize
        aria-label="A line for today's note"
        placeholder={lines.length ? "Another line…" : "A line about today…"}
        value={line}
        onChange={(event) => setLine(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void save();
          }
        }}
        minRows={lines.length ? 1 : 2}
        maxRows={8}
        className="think-write font-heading"
      />
      <div className="think-card-foot">
        {note ? (
          <Link
            href={`/think/${note.id}`}
            onClick={() => onOpen(note)}
            className="think-quiet -ml-1"
          >
            Open, {countThoughts(lines.length)}
          </Link>
        ) : (
          <span>Starts fresh each day</span>
        )}
        {line.trim() && (
          <Button
            type="submit"
            variant="primary"
            disabled={saving}
            className="!h-11 !rounded-full"
          >
            {saving ? "Adding…" : "Add"}
          </Button>
        )}
      </div>
    </form>
  );
}
