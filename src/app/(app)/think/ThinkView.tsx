"use client";

import { use, useCallback, useMemo, useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, MessageCircle, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useUserId } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon as UiIcon } from "@/components/ui/Icon";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useAccountClock } from "@/hooks/useAccountClock";
import { useRealtime } from "@/hooks/useRealtime";
import { createClient } from "@/lib/supabase";
import { friendlyError } from "@/lib/friendly-error";
import { moveItemToTrashPatch } from "@/lib/item-lifecycle";
import type { Clock } from "@/lib/do-buckets";
import {
  countThoughts,
  dailyNoteTitle,
  isDailyNote,
  thoughtsIn,
  timeOn,
  worthAnotherLook,
} from "@/lib/think-desk";
import {
  createThread,
  fetchThreads,
  threadsQueryKey,
  type Thread,
  type ThreadView,
} from "@/lib/think-threads";
import { useAppStore } from "@/store/useAppStore";
import { ThreadCard } from "./ThreadCard";
import { TodayNote } from "./TodayNote";

const VIEWS: { label: string; value: ThreadView }[] = [
  { label: "Active", value: "active" },
  { label: "Archive", value: "archive" },
  { label: "Trash", value: "trash" },
];

/** The order fetchThreads returns: pinned first, then the latest. */
const inOrder = (a: Thread, b: Thread) =>
  a.is_pinned !== b.is_pinned
    ? Number(b.is_pinned) - Number(a.is_pinned)
    : Date.parse(b.last_updated) - Date.parse(a.last_updated);

export function ThinkView({
  threadsPromise,
  clock: serverClock,
}: {
  /** Active threads streamed by the server page; undefined if that failed. */
  threadsPromise: Promise<Thread[] | undefined>;
  /** The saved timezone and request time the server drew the desk with. */
  clock: Required<Clock>;
}) {
  const userId = useUserId();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const setPrefetchedThread = useAppStore((s) => s.setPrefetchedThread);
  const clock = useAccountClock(serverClock);
  const [view, setView] = useState<ThreadView>("active");
  const [search, setSearch] = useState("");
  const [starting, setStarting] = useState(false);

  // A cached list renders at once; only a cold load of the Active view
  // reads the server's stream.
  const serverThreads =
    view === "active" && !queryClient.getQueryData(threadsQueryKey("active"))
      ? use(threadsPromise)
      : undefined;
  const {
    data: threads = [],
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: threadsQueryKey(view),
    queryFn: () => fetchThreads(supabase, userId, view),
    initialData: serverThreads,
  });
  // Invalidates ["threads"], which covers every view's query.
  useRealtime("threads");

  const setThreads = useCallback(
    (update: (current: Thread[]) => Thread[]) =>
      queryClient.setQueryData<Thread[]>(threadsQueryKey(view), (current) =>
        update(current ?? []),
      ),
    [queryClient, view],
  );
  const change = (id: string, patch: Partial<Thread>) =>
    setThreads((current) =>
      current.map((t) => (t.id === id ? { ...t, ...patch } : t)).sort(inOrder),
    );
  const open = (thread: Thread) => setPrefetchedThread(thread.id, thread);

  const startThread = async () => {
    if (starting) return;
    setStarting(true);
    try {
      router.push(`/think/${await createThread(supabase, userId)}`);
      void queryClient.invalidateQueries({ queryKey: ["threads"] });
    } catch (error) {
      toast.error("Couldn't start a thread", {
        description: friendlyError(error),
      });
    } finally {
      setStarting(false);
    }
  };

  const moveToTrash = async (thread: Thread) => {
    setThreads((current) => current.filter((t) => t.id !== thread.id));
    const { error } = await supabase
      .from("threads")
      .update(moveItemToTrashPatch())
      .eq("id", thread.id)
      .eq("user_id", userId);
    if (error) {
      toast.error("Couldn't move it to the trash", {
        description: friendlyError(error),
      });
      void refetch();
      return;
    }
    // The Trash tab may hold a list from before this.
    void queryClient.invalidateQueries({
      queryKey: threadsQueryKey("trash"),
    });
    toast.success("Moved to trash");
  };

  const togglePin = async (thread: Thread) => {
    const is_pinned = !thread.is_pinned;
    if (is_pinned && threads.filter((t) => t.is_pinned).length >= 3) {
      toast.error("You can pin up to 3 threads");
      return;
    }
    change(thread.id, { is_pinned });
    const { error } = await supabase
      .from("threads")
      .update({ is_pinned })
      .eq("id", thread.id);
    if (error) {
      toast.error("Couldn't change the pin", {
        description: friendlyError(error),
      });
      void refetch();
    }
  };

  const notNow = async (thread: Thread) => {
    const stale_prompt_at = new Date().toISOString();
    change(thread.id, { stale_prompt_at });
    const { error } = await supabase
      .from("threads")
      .update({ stale_prompt_at })
      .eq("id", thread.id);
    if (error) {
      toast.error("Couldn't put it away", {
        description: friendlyError(error),
      });
      void refetch();
    }
  };

  const active = view === "active";
  const note = active
    ? threads.find(
        (t) => t.title === dailyNoteTitle(new Date(clock.now), clock.timeZone),
      )
    : undefined;
  const old = active ? worthAnotherLook(threads, clock.now) : undefined;
  // With nothing old to bring back, the thread you were last in.
  const featured =
    old ??
    (active
      ? threads
          .filter((t) => !isDailyNote(t) && thoughtsIn(t).length > 0)
          .sort(
            (a, b) => Date.parse(b.last_updated) - Date.parse(a.last_updated),
          )[0]
      : undefined);

  const query = search.trim().toLowerCase();
  const listed = query
    ? threads.filter(
        (t) =>
          t.title.toLowerCase().includes(query) ||
          t.entries?.some((e) => e.text.toLowerCase().includes(query)),
      )
    : threads.filter((t) => t !== featured && t !== note);

  return (
    <>
      <div className="do-toolbar mt-2">
        <SegmentedControl
          look="tabs"
          label="Thread view"
          value={view}
          onChange={setView}
          options={VIEWS}
        />
        <Button
          variant="primary"
          aria-label="New thread"
          disabled={starting}
          onClick={startThread}
          className="!h-11 !rounded-full max-md:!w-11 max-md:!px-0"
        >
          <UiIcon className="size-[18px]" icon={Plus} />
          <span className="hidden md:inline">New thread</span>
        </Button>
      </div>

      {isPending ? (
        <div className="py-6">
          <PageSkeleton count={4} type="card" />
        </div>
      ) : isError && threads.length === 0 ? (
        <EmptyState
          className="mt-6"
          heading="h2"
          icon={MessageCircle}
          title="Couldn't load your threads"
          description="They're safe. Check your connection and try again."
          action={
            <Button variant="secondary" onClick={() => void refetch()}>
              Try again
            </Button>
          }
        />
      ) : (
        <>
          {active && (
            <div className="think-desk">
              {featured ? (
                <section className="think-feature">
                  <p className="think-eyebrow">
                    {old
                      ? `Worth another look, ${timeOn(old.last_updated, clock.now)}`
                      : "Where you left off"}
                  </p>
                  <h2 className="think-feature-title font-heading">
                    {featured.title}
                  </h2>
                  <p className="think-feature-text font-heading">
                    {thoughtsIn(featured).at(-1)?.text}
                  </p>
                  <div className="think-feature-acts">
                    <Link
                      href={`/think/${featured.id}#write`}
                      onClick={() => open(featured)}
                      className={buttonVariants({
                        variant: "primary",
                        className: "!h-11 !rounded-full",
                      })}
                    >
                      {old ? "Pick it up" : "Carry on"}
                    </Link>
                    {old && (
                      <button
                        type="button"
                        onClick={() => notNow(old)}
                        className="think-quiet"
                      >
                        Not now
                      </button>
                    )}
                    <span className="think-feature-count">
                      <UiIcon className="size-[18px]" icon={MessageCircle} />
                      {countThoughts(thoughtsIn(featured).length)}
                    </span>
                  </div>
                </section>
              ) : (
                <section className="think-feature">
                  <p className="think-eyebrow">A place to start</p>
                  <h2 className="think-feature-title font-heading">
                    What do you keep coming back to?
                  </h2>
                  <p className="think-feature-text font-heading">
                    A question works well: “What if I…” or “I wonder…”. Add to
                    it whenever another thought turns up.
                  </p>
                  <div className="think-feature-acts">
                    <Button
                      variant="primary"
                      disabled={starting}
                      onClick={startThread}
                      className="!h-11 !rounded-full"
                    >
                      Start a thread
                    </Button>
                  </div>
                </section>
              )}
              <TodayNote note={note} clock={clock} onOpen={open} />
            </div>
          )}

          {(listed.length > 0 || query) && (
            <section aria-labelledby="think-list" className="think-list">
              <div className="think-list-head">
                <h2 id="think-list" className="think-list-title font-heading">
                  {query
                    ? "Found"
                    : view === "trash"
                      ? "In the trash"
                      : view === "archive"
                        ? "Archived"
                        : "Recent"}
                  <span className="think-list-count">{listed.length}</span>
                </h2>
                <div className="relative">
                  <UiIcon
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[var(--text-3)]"
                    icon={Search}
                  />
                  <input
                    type="search"
                    aria-label="Search threads"
                    placeholder="Search threads"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="input-search think-search"
                  />
                </div>
              </div>
              {listed.length === 0 ? (
                <p role="status" className="think-none">
                  No thread mentions “{search.trim()}”.
                </p>
              ) : (
                <div className="think-grid">
                  <AnimatePresence initial={false} mode="popLayout">
                    {listed.map((thread) => (
                      <m.div
                        key={thread.id}
                        // Measuring every card on each keystroke of a long
                        // list isn't worth the glide.
                        layout={listed.length <= 30 ? "position" : false}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{
                          duration: 0.24,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="grid"
                      >
                        <ThreadCard
                          thread={thread}
                          clock={clock}
                          onOpen={() => open(thread)}
                          onPin={active ? () => togglePin(thread) : undefined}
                          onTrash={
                            active ? () => moveToTrash(thread) : undefined
                          }
                        />
                      </m.div>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </section>
          )}

          {!active && threads.length === 0 && (
            <EmptyState
              className="mt-6"
              heading="h2"
              icon={view === "trash" ? Trash2 : Archive}
              title={view === "trash" ? "Trash is empty" : "Nothing archived"}
              description={
                view === "trash"
                  ? "Threads you throw away wait here for 30 days."
                  : "Threads you've finished with rest here."
              }
            />
          )}
        </>
      )}
    </>
  );
}
