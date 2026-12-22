import type { CSSProperties } from "react";
import Link from "next/link";
import { Pin, Trash2 } from "lucide-react";
import { Icon as UiIcon } from "@/components/ui/Icon";
import { threadInk } from "@/lib/thread-colors";
import {
  cardTitle,
  countThoughts,
  dayName,
  isDailyNote,
  thoughtsIn,
} from "@/lib/think-desk";
import type { Thread } from "@/lib/think-threads";
import type { Clock } from "@/lib/do-buckets";

/** A thread on the desk: its title, its latest thought, and when. */
export function ThreadCard({
  thread,
  clock,
  onOpen,
  onPin,
  onTrash,
}: {
  thread: Thread;
  clock: Clock;
  onOpen: () => void;
  /** Left out for threads that are archived or in the trash. */
  onPin?: () => void;
  onTrash?: () => void;
}) {
  const thoughts = thoughtsIn(thread);
  const latest = thoughts.at(-1)?.text;
  return (
    <article
      className="think-card group"
      style={{ "--k": threadInk(thread.color_accent) } as CSSProperties}
    >
      {isDailyNote(thread) && <p className="think-eyebrow">Daily note</p>}
      <h3
        // Element Timing: when thread titles first paint (React's types lack
        // the attribute).
        {...{ elementtiming: "thread-title" }}
        className="think-card-title font-heading"
      >
        <Link
          href={`/think/${thread.id}`}
          onClick={onOpen}
          className="think-card-link"
        >
          {cardTitle(thread)}
        </Link>
      </h3>
      {latest && <p className="think-card-text">{latest}</p>}
      <div className="think-card-foot">
        <span className="think-dot" aria-hidden="true" />
        <span>
          {dayName(thread.last_updated, clock.now, clock.timeZone)},{" "}
          {countThoughts(thoughts.length).toLowerCase()}
        </span>
        {onPin && onTrash && (
          <span className="think-card-acts">
            <button
              type="button"
              onClick={onTrash}
              aria-label={`Move ${thread.title} to trash`}
              className="think-act think-act-danger row-actions max-md:!hidden"
            >
              <UiIcon className="size-[18px]" icon={Trash2} />
            </button>
            <button
              type="button"
              onClick={onPin}
              aria-label={
                thread.is_pinned
                  ? `Unpin ${thread.title}`
                  : `Pin ${thread.title}`
              }
              aria-pressed={Boolean(thread.is_pinned)}
              className={
                thread.is_pinned ? "think-act" : "think-act row-actions"
              }
            >
              <UiIcon className="size-[18px]" icon={Pin} />
            </button>
          </span>
        )}
      </div>
    </article>
  );
}
