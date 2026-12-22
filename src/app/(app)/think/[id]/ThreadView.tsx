"use client";

import { use, useMemo, useState, type CSSProperties } from "react";
import { AnimatePresence, m } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowDown,
  MessageCircle,
  Pin,
  RefreshCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { buttonVariants } from "@/components/ui/button-variants";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon as UiIcon } from "@/components/ui/Icon";
import { useAccountClock } from "@/hooks/useAccountClock";
import { useRealtime } from "@/hooks/useRealtime";
import type { Clock } from "@/lib/do-buckets";
import { friendlyError } from "@/lib/friendly-error";
// INFRA-19: status writes on entity tables go through item-lifecycle.ts
import {
  archiveThreadPatch,
  moveItemToTrashPatch,
  restoreItemPatch,
} from "@/lib/item-lifecycle";
import { createClient } from "@/lib/supabase";
import {
  countThoughts,
  dayName,
  isDailyNote,
  thoughtsIn,
} from "@/lib/think-desk";
import {
  appendThreadEntry,
  fetchThread,
  removeThreadEntry,
  threadQueryKey,
  threadsQueryKey,
  type Thread,
  type ThreadEntry,
} from "@/lib/think-threads";
import { threadInk } from "@/lib/thread-colors";
import { formatClockTime } from "@/lib/zoned-date";
import { useAppStore } from "@/store/useAppStore";
import { ThreadAside } from "./ThreadAside";
import { ThreadColor } from "./ThreadColor";
import { ThreadComposer } from "./ThreadComposer";
import { ThreadLoading } from "./ThreadLoading";
import { ThreadTitle } from "./ThreadTitle";

/** From here on the end of the thread is a scroll away. */
const LONG_THREAD = 6;

export function ThreadView({
  id,
  threadPromise,
  clock: serverClock,
}: {
  id: string;
  /** Streamed by the server page: null if it isn't there, undefined if the
      request failed. */
  threadPromise: Promise<Thread | null | undefined>;
  clock: Required<Clock>;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const clock = useAccountClock(serverClock);
  const key = threadQueryKey(id);
  // A thread opened from a list is on screen at once, from the list's copy,
  // and refreshes behind it.
  const prefetched = useAppStore((s) => s.prefetchedThreads[id]) as
    Thread | undefined;
  const cached = queryClient.getQueryData<Thread | null>(key);
  const initial =
    cached === undefined && !prefetched ? use(threadPromise) : prefetched;
  const {
    data: thread,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: key,
    queryFn: () => fetchThread(supabase, id),
    initialData: initial,
    initialDataUpdatedAt: prefetched ? 0 : undefined,
    staleTime: 30_000,
  });
  // Invalidates ["threads"], which this thread is under.
  useRealtime("threads");

  const [confirmTrash, setConfirmTrash] = useState(false);
  const [doomed, setDoomed] = useState<ThreadEntry | null>(null);

  if (isPending) return <ThreadLoading />;
  if (!thread) {
    return (
      <EmptyState
        className="mt-6"
        heading="h2"
        icon={MessageCircle}
        title={isError ? "Couldn't load this thread" : "Thread not found"}
        description={
          isError
            ? "It's safe. Check your connection and try again."
            : "It may have been deleted for good."
        }
        action={
          isError ? (
            <button
              type="button"
              onClick={() => void refetch()}
              className={buttonVariants({ variant: "secondary" })}
            >
              Try again
            </button>
          ) : (
            <Link
              href="/think"
              className={buttonVariants({ variant: "secondary" })}
            >
              Back to Think
            </Link>
          )
        }
      />
    );
  }

  const put = (patch: Partial<Thread>) =>
    queryClient.setQueryData<Thread | null>(
      key,
      (current) => current && { ...current, ...patch },
    );
  const refreshLists = () =>
    queryClient.invalidateQueries({ queryKey: ["threads"] });

  /** Shows a change at once and takes it back if it can't be saved. */
  const save = async (patch: Partial<Thread>, failure: string) => {
    const before = Object.fromEntries(
      Object.keys(patch).map((k) => [k, thread[k as keyof Thread]]),
    ) as Partial<Thread>;
    put(patch);
    const { error } = await supabase
      .from("threads")
      .update(patch as never)
      .eq("id", id);
    if (error) {
      put(before);
      toast.error(failure, {
        description:
          "title" in patch && error.code === "23505"
            ? "Another thread already has that name."
            : friendlyError(error),
      });
      return false;
    }
    void refreshLists();
    return true;
  };

  const addEntry = async (text: string) => {
    try {
      // Appended on the server: rebuilding the array from this page's copy
      // overwrote anything added meanwhile.
      const entries = await appendThreadEntry(supabase, id, {
        text,
        created_at: new Date().toISOString(),
      });
      put({ entries: entries as Thread["entries"] });
      void refreshLists();
      return true;
    } catch (error) {
      toast.error("Couldn't save that", { description: friendlyError(error) });
      return false;
    }
  };

  const deleteEntry = async () => {
    if (!doomed) return;
    try {
      // By the entry's own timestamp, not its position: after the list
      // changed, the index pointed at a different entry.
      const entries = await removeThreadEntry(supabase, id, doomed.created_at);
      put({ entries: entries as Thread["entries"] });
      void refreshLists();
    } catch (error) {
      toast.error("Couldn't delete that entry", {
        description: friendlyError(error),
      });
    } finally {
      setDoomed(null);
    }
  };

  const setAside = thread.status !== "active";
  const inTrash = thread.status === "deleted";

  const archiveOrRestore = async () => {
    const patch = setAside ? restoreItemPatch("active") : archiveThreadPatch();
    if (await save(patch, "Couldn't move the thread")) {
      toast.success(setAside ? "Thread restored" : "Thread archived");
      if (!setAside) router.push("/think");
    }
  };

  const trash = async () => {
    setConfirmTrash(false);
    if (!inTrash) {
      if (await save(moveItemToTrashPatch(), "Couldn't move it to the trash")) {
        toast.success("Moved to trash");
        router.push("/think");
      }
      return;
    }
    const { error } = await supabase.from("threads").delete().eq("id", id);
    if (error) {
      toast.error("Couldn't delete it", { description: friendlyError(error) });
      return;
    }
    toast.success("Permanently deleted");
    // Only the list it was in: this page would look for a thread that's gone.
    void queryClient.invalidateQueries({ queryKey: threadsQueryKey("trash") });
    router.push("/think");
  };

  const thoughts = thoughtsIn(thread);
  const started = thread.created_at ?? thoughts[0]?.created_at;

  return (
    <div
      className="thread-page"
      style={{ "--k": threadInk(thread.color_accent) } as CSSProperties}
    >
      <div className="min-w-0">
        {isDailyNote(thread) && <p className="think-eyebrow">Daily note</p>}
        <ThreadTitle
          title={thread.title}
          isNew={thoughts.length === 0}
          onRename={(title) => save({ title }, "Couldn't rename it")}
        />
        <div className="thread-meta">
          <ThreadColor
            color={thread.color_accent}
            onChange={(color_accent) =>
              save({ color_accent }, "Couldn't change the colour")
            }
          />
          <p className="min-w-0">
            {started &&
              `Started ${dayName(started, clock.now, clock.timeZone).replace(/^(Today|Yesterday)$/, (day) => day.toLowerCase())}, `}
            {countThoughts(thoughts.length).toLowerCase()}
          </p>
          <div className="ml-auto flex">
            <button
              type="button"
              onClick={() =>
                save(
                  { is_pinned: !thread.is_pinned },
                  "Couldn't change the pin",
                )
              }
              aria-label={thread.is_pinned ? "Unpin thread" : "Pin thread"}
              aria-pressed={thread.is_pinned}
              title={thread.is_pinned ? "Unpin" : "Pin"}
              className="think-act"
            >
              <UiIcon className="size-[18px]" icon={Pin} />
            </button>
            <button
              type="button"
              onClick={archiveOrRestore}
              aria-label={setAside ? "Restore thread" : "Archive thread"}
              title={setAside ? "Restore" : "Archive"}
              className="think-act"
            >
              <UiIcon
                className="size-[18px]"
                icon={setAside ? RefreshCcw : Archive}
              />
            </button>
            <button
              type="button"
              onClick={() => setConfirmTrash(true)}
              aria-label={inTrash ? "Delete permanently" : "Move to trash"}
              title={inTrash ? "Delete permanently" : "Move to trash"}
              className="think-act think-act-danger"
            >
              <UiIcon className="size-[18px]" icon={Trash2} />
            </button>
          </div>
        </div>
        {thoughts.length > LONG_THREAD && !setAside && (
          <a href="#write" className="think-quiet mb-4">
            <UiIcon className="size-[18px]" icon={ArrowDown} />
            Go to the latest
          </a>
        )}

        {thoughts.length > 0 && (
          <ol className="thread-line">
            <AnimatePresence initial={false}>
              {thoughts.map((entry, i) => (
                <m.li
                  key={`${entry.created_at}-${i}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="thread-entry group"
                >
                  <time dateTime={entry.created_at} className="thread-when">
                    {dayName(entry.created_at, clock.now, clock.timeZone)}
                    <span>
                      {entry.created_at &&
                        formatClockTime(
                          new Date(entry.created_at),
                          clock.timeZone,
                        )}
                    </span>
                  </time>
                  <p className="thread-text font-heading">{entry.text}</p>
                  <button
                    type="button"
                    onClick={() => setDoomed(entry)}
                    aria-label="Delete entry"
                    className="think-act think-act-danger row-actions thread-entry-delete"
                  >
                    <UiIcon className="size-[18px]" icon={Trash2} />
                  </button>
                </m.li>
              ))}
            </AnimatePresence>
          </ol>
        )}

        {setAside ? (
          <p className="thread-aside-note">
            {inTrash
              ? "This thread is in the trash. Restore it to add to it."
              : "This thread is archived. Restore it to add to it."}
          </p>
        ) : (
          <ThreadComposer onAdd={addEntry} />
        )}
      </div>

      {!setAside && (
        <ThreadAside
          thread={thread}
          clock={clock}
          onEntries={(entries) => {
            put({ entries });
            void refreshLists();
          }}
        />
      )}

      <ConfirmModal
        isOpen={confirmTrash}
        onClose={() => setConfirmTrash(false)}
        onConfirm={trash}
        title={inTrash ? "Delete permanently?" : "Move to Trash?"}
        description={
          inTrash
            ? "This action cannot be undone."
            : "This thread will be moved to the trash and permanently deleted after 30 days."
        }
        confirmLabel={inTrash ? "Delete permanently" : "Move to Trash"}
        confirmDestructive
      />
      <ConfirmModal
        isOpen={doomed !== null}
        onClose={() => setDoomed(null)}
        onConfirm={deleteEntry}
        title="Delete Entry?"
        description="Are you sure you want to delete this thought? This action cannot be undone."
        confirmDestructive
        confirmLabel="Delete"
      />
    </div>
  );
}
