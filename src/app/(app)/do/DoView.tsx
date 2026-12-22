"use client";
import { EmptyState } from "@/components/ui/EmptyState";
import { Enso } from "@/components/ui/Enso";
import type { TaskRecord } from "@/lib/task-cache";
import { useUserId } from "@/components/providers/SessionProvider";
import { DoTrail } from "@/components/ui/DoTrail";

import React, {
  Suspense,
  use,
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { m, AnimatePresence } from "framer-motion";
import { createClient, safeMutate } from "@/lib/supabase";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { TaskCard } from "@/components/features/TaskCard";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Wind,
  CheckCircle2,
  Trash2,
  Archive,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import Link from "next/link";
import { useRealtime } from "@/hooks/useRealtime";
import { useQueryState, parseAsString, parseAsStringEnum } from "nuqs";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useHaptics } from "@/hooks/useHaptics";
import { ContextualTip } from "@/components/ui/ContextualTip";
import { useAppStore } from "@/store/useAppStore";
import {
  COMPLETE_HOLD_MS,
  DEFAULT_DO_CATEGORIES,
  categoryInk,
} from "@/lib/constants";
// INFRA-19: all status writes on entity tables go through item-lifecycle.ts
import { completeTaskPatch, uncompleteTaskPatch } from "@/lib/item-lifecycle";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { dayProgress, dayProgressLabel } from "@/lib/day-progress";
import { Button } from "@/components/ui/button";
import { Icon as UiIcon } from "@/components/ui/Icon";
import dynamic from "next/dynamic";
import { withPreload } from "@/lib/preloadable";
import { WeekRange, WeekSky } from "@/components/ui/WeekScene";
import {
  columnCounts,
  countByDate,
  localDate,
  localKey,
  monthTitle,
  stepDate,
  weekdayOf,
  weekLabel,
  weekOf,
  type CalendarSpan,
} from "@/lib/calendar-week";
import { hourIn } from "@/lib/greeting";
import { skyFor } from "@/lib/sky";
import { TaskAddPanel } from "@/components/features/TaskAddPanelLazy";
import {
  fetchActiveTasks,
  fetchDoneTimes,
  ARCHIVE_PAGE,
  fetchArchivedPage,
} from "@/lib/do-tasks";
import { bucketTasks, type Clock as ListClock } from "@/lib/do-buckets";
import { useShallow } from "zustand/shallow";
import { DisplayClockProvider, useLiveClock } from "@/lib/display-clock";
import {
  dateKeyIn,
  deviceTimeZone,
  formatLongDate,
  formatShortDateWithYear,
} from "@/lib/zoned-date";
import { friendlyError } from "@/lib/friendly-error";

// Only after a reminder is tapped, so it stays out of Do's initial JS.
const ReminderSheet = dynamic(
  () =>
    import("@/components/features/ReminderSheet").then((m) => ({
      default: m.ReminderSheet,
    })),
  { ssr: false },
);

// Heavy, closed-by-default surfaces loaded on demand (same pattern as
// DynamicModals) so /do's initial bundle and hydration exclude them. The
// task panel's lazy wrapper is shared with Home (TaskAddPanelLazy).
export const CalendarView = withPreload(
  dynamic(
    () =>
      import("@/components/features/calendar/CalendarView").then((m) => ({
        default: m.CalendarView,
      })),
    { ssr: false, loading: () => null },
  ),
  () => import("@/components/features/calendar/CalendarView"),
);

const noSubscription = () => () => {};

/**
 * The task row shape comes from the generated Database types rather than a
 * hand-written local copy — two divergent copies used to exist (here and on
 * the home dashboard) and neither matched the column nullability.
 */
type Task = TaskRecord;

/** Completion times of tasks finished in the last day: how far today is. */
const DONE_KEY = ["done-times"];
const REALTIME_OPTIONS = { queryKey: DONE_KEY };

const Column = React.memo(
  ({
    title,
    tasks: colTasks,
    completing,
    completeTask,
    openEditPanel,
    fetchTasks,
    newTaskIds,
  }: {
    title: string;
    tasks: Task[];
    completing: string | null;
    completeTask: (e: React.MouseEvent, id: string) => void;
    openEditPanel: (task: Task) => void;
    fetchTasks: () => void;
    newTaskIds: Set<string>;
  }) => (
    // Its own Suspense boundary, so each section's cards hydrate as a
    // separate task rather than all in one long one. Never suspends; the
    // server HTML is unchanged.
    <Suspense fallback={null}>
      <section aria-label={title} className="min-w-0 flex-1">
        <div className="mb-3 flex items-center gap-2.5">
          <h2 className="font-heading text-[1.3125rem] leading-tight font-medium text-[var(--text-1)]">
            {title}
          </h2>
          {colTasks.length > 0 && (
            <span className="count-pill">{colTasks.length}</span>
          )}
        </div>
        <div className="space-y-2">
          <AnimatePresence mode="popLayout">
            {colTasks.length === 0 ? (
              <div className="rounded-[18px] border border-dashed border-[var(--border-default)] py-6 text-center text-[length:var(--text-ui)] text-[var(--text-3)]">
                Nothing here
              </div>
            ) : (
              colTasks.map((t) => (
                <m.div
                  key={t.id}
                  layout
                  initial={
                    newTaskIds.has(t.id)
                      ? { opacity: 0, y: -12, scale: 0.97 }
                      : false
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{
                    duration: 0.25,
                    ease: [0.25, 0.46, 0.45, 0.94],
                  }}
                >
                  <TaskCard
                    task={t}
                    completing={completing}
                    completeTask={completeTask}
                    openEditPanel={openEditPanel}
                    fetchTasks={fetchTasks}
                  />
                </m.div>
              ))
            )}
          </AnimatePresence>
        </div>
      </section>
    </Suspense>
  ),
);
Column.displayName = "Column";

/**
 * Resolves the server's streamed tasks, then renders the view with plain
 * data. Kept separate on purpose: when a component suspends on use() during
 * server rendering and is replayed, nuqs's useQueryState (useOptimistic
 * underneath) came back without a URLSearchParams whenever the URL had a
 * query string — "initialSearchParams.getAll is not a function", and React
 * fell back to client rendering for /do?view=... . Nothing below this
 * boundary suspends.
 */
export function DoView({
  tasksPromise,
  donePromise,
  clock: serverClock,
}: {
  /** Started by the server page and streamed; null when that fetch failed. */
  tasksPromise: Promise<Task[] | null>;
  /** When today's finished tasks were finished; the same way. */
  donePromise: Promise<string[] | null>;
  /** The saved timezone and the request time the server drew the list for. */
  clock: Required<ListClock>;
}) {
  const queryClient = useQueryClient();
  // Returning to Do renders from the cache at once; only a cold load waits
  // on the server's streamed tasks, already resolved by hydration.
  const serverTasks = queryClient.getQueryData<Task[]>(["tasks"])
    ? undefined
    : (use(tasksPromise) ?? undefined);
  const serverDone = queryClient.getQueryData<string[]>(DONE_KEY)
    ? undefined
    : (use(donePromise) ?? undefined);
  // The list is drawn on the server in the saved timezone. The first
  // browser render uses the same clock so hydration matches, then it moves
  // to the device's zone (or the user's chosen one when automatic is off).
  const { savedZone, automatic } = useAppStore(
    useShallow((s) => ({
      savedZone: s.userSettings.timezone,
      automatic: s.userSettings.timezone_auto !== false,
    })),
  );
  const clock = useLiveClock(serverClock, () =>
    automatic || !savedZone ? deviceTimeZone() : savedZone,
  );
  return (
    <DisplayClockProvider clock={clock}>
      <DoBoard
        serverTasks={serverTasks}
        serverDone={serverDone}
        clock={clock}
      />
    </DisplayClockProvider>
  );
}

function DoBoard({
  serverTasks,
  serverDone,
  clock,
}: {
  serverTasks: Task[] | undefined;
  serverDone: string[] | undefined;
  clock: ListClock;
}) {
  const userId = useUserId();
  const supabase = useMemo(() => createClient(), []);
  const initialFilter = "all";

  const queryClient = useQueryClient();
  const [categoryFilter, setCategoryFilter] = useQueryState(
    "filter",
    parseAsString.withDefault(initialFilter),
  );
  const [completing, setCompleting] = useState<string | null>(null);
  const [newTaskIds, setNewTaskIds] = useState<Set<string>>(new Set());
  const prevTaskIdsRef = useRef<Set<string>>(new Set());
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [taskToEdit, setTaskToEdit] = useState<Task | null>(null);
  const [initialDeadline, setInitialDeadline] = useState<Date | null>(null);

  const userSettings = useAppStore((s) => s.userSettings);
  const isBoardView = userSettings?.default_view === "board";
  const haptics = useHaptics();

  const {
    data: tasks = [],
    isLoading,
    refetch: fetchTasks,
  } = useQuery({
    queryKey: ["tasks"],
    queryFn: () => fetchActiveTasks(supabase, userId),
    initialData: serverTasks,
  });
  const loading = isLoading;
  const { data: doneTimes = [] } = useQuery({
    queryKey: DONE_KEY,
    queryFn: () => fetchDoneTimes(supabase, userId),
    initialData: serverDone,
  });
  const refreshDone = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: DONE_KEY }),
    [queryClient],
  );
  const day = useMemo(
    () => dayProgress(tasks, doneTimes, clock),
    [tasks, doneTimes, clock],
  );

  // A tapped task reminder opens /do?remind=<id> (push_reminders).
  const [remindId, setRemindId] = useQueryState("remind", parseAsString);
  // A search result opens /do?task=<id>: that task, in the editor.
  const [openTaskId, setOpenTaskId] = useQueryState("task", parseAsString);
  const remindedTask =
    remindId && !loading
      ? (tasks.find((t) => t.id === remindId) ?? null)
      : null;
  useEffect(() => {
    // Finished or deleted since the reminder went out: nothing to ask.
    if (remindId && !loading && !remindedTask) void setRemindId(null);
  }, [remindId, loading, remindedTask, setRemindId]);

  useEffect(() => {
    const currentIds = new Set(tasks.map((t) => t.id));
    const added = tasks
      .filter((t) => !prevTaskIdsRef.current.has(t.id))
      .map((t) => t.id);
    if (added.length > 0) {
      setNewTaskIds((prev) => new Set([...prev, ...added]));
      setTimeout(() => {
        setNewTaskIds((prev) => {
          const next = new Set(prev);
          added.forEach((id) => next.delete(id));
          return next;
        });
      }, 400);
    }
    prevTaskIdsRef.current = currentIds;
  }, [tasks]);

  const [viewMode, setViewMode] = useQueryState<"board" | "today" | "calendar">(
    "view",
    parseAsStringEnum<"board" | "today" | "calendar">([
      "board",
      "today",
      "calendar",
    ]).withDefault("board"),
  );

  // Restore the last-used view after hydration. Reading localStorage during
  // render made the server ("board") and client (stored view) disagree,
  // which React reported as a hydration mismatch. An explicit ?view= in the
  // URL still wins.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("view")) return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem("presense_do_view");
    } catch {
      return;
    }
    if (stored === "today" || stored === "calendar") void setViewMode(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleViewMode = (mode: "board" | "today" | "calendar") => {
    setViewMode(mode);
    localStorage.setItem("presense_do_view", mode);
  };

  // The calendar's range and date live here, not in the calendar: its title
  // and mountains are the page's header, drawn before its grids have loaded.
  const [span, setSpan] = useQueryState<CalendarSpan>(
    "subview",
    parseAsStringEnum<CalendarSpan>(["day", "week", "month"]).withDefault(
      "week",
    ),
  );
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("subview")) return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem("presense_calendar_view");
    } catch {
      return;
    }
    if (stored === "day" || stored === "month") void setSpan(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const chooseSpan = (next: CalendarSpan) => {
    void setSpan(next);
    try {
      localStorage.setItem("presense_calendar_view", next);
    } catch {
      // Storage can be unavailable (private mode); it just isn't remembered.
    }
  };
  // The grids read the device's own clock, so the peaks over them do too.
  const deviceZone = useSyncExternalStore(
    noSubscription,
    deviceTimeZone,
    () => clock.timeZone ?? "UTC",
  );
  const todayKey = dateKeyIn(new Date(clock.now), deviceZone);
  // Null follows today, past midnight as well.
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const dateKey = pickedDate ?? todayKey;
  const calendarDate = useMemo(() => localDate(dateKey), [dateKey]);

  const [showArchive, setShowArchive] = useState(false);
  const [archivedTasks, setArchivedTasks] = useState<Task[]>([]);
  // A page at a time: it used to load every task ever completed.
  const [archiveLimit, setArchiveLimit] = useState(ARCHIVE_PAGE);
  const [archiveHasMore, setArchiveHasMore] = useState(false);

  const fetchArchived = useCallback(async () => {
    try {
      const page = await fetchArchivedPage(supabase, userId, archiveLimit);
      setArchivedTasks(page.tasks as Task[]);
      setArchiveHasMore(page.hasMore);
    } catch {
      toast.error("Couldn't load completed tasks");
    }
  }, [supabase, userId, archiveLimit]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (showArchive) fetchArchived();
  }, [fetchArchived, showArchive]);

  // ["tasks"] is invalidated by useRealtime("items") itself.
  useRealtime("items", undefined, REALTIME_OPTIONS);

  // A double-click used to send two completes and show two toasts.
  const completingIds = useRef(new Set<string>());
  const completeTask = useCallback(
    async (e: React.MouseEvent | null, id: string) => {
      e?.stopPropagation();
      if (completingIds.current.has(id)) return;
      completingIds.current.add(id);
      setTimeout(() => completingIds.current.delete(id), COMPLETE_HOLD_MS);

      // Set completing state — TaskCard shows the checkmark animation
      setCompleting(id);
      haptics.success();

      // Let the completion moment (pop, tick, strike-through; globals.css)
      // finish before AnimatePresence folds the row away.
      setTimeout(() => {
        queryClient.setQueryData<Task[]>(["tasks"], (old) =>
          old?.filter((t) => t.id !== id),
        );
        // The marker climbs as the row folds away.
        queryClient.setQueryData<string[]>(DONE_KEY, (old) => [
          ...(old ?? []),
          new Date().toISOString(),
        ]);
        setCompleting(null);
      }, COMPLETE_HOLD_MS);

      try {
        const { error } = await supabase
          .from("items")
          .update(completeTaskPatch())
          .eq("id", id);
        if (error) throw error;

        toast.success("Task completed", {
          action: {
            label: "Undo",
            onClick: async () => {
              const { success } = await safeMutate(
                () =>
                  supabase
                    .from("items")
                    .update(uncompleteTaskPatch())
                    .eq("id", id),
                "Failed to restore task",
              );
              if (!success) return;
              fetchTasks();
              refreshDone();
              toast.success("Task restored");
            },
          },
          duration: 5000,
        });
        if (showArchive) fetchArchived();
      } catch (err: unknown) {
        setCompleting(null);
        queryClient.invalidateQueries({ queryKey: ["tasks"] });
        // After the hold above has added it.
        setTimeout(refreshDone, COMPLETE_HOLD_MS);
        toast.error("Failed to complete task", {
          description: friendlyError(err),
        });
      }
    },
    [
      haptics,
      queryClient,
      supabase,
      fetchTasks,
      refreshDone,
      showArchive,
      fetchArchived,
    ],
  );

  const restoreTask = async (id: string) => {
    try {
      useAppStore.getState().markMutation();
      const { success } = await safeMutate(
        () => supabase.from("items").update(uncompleteTaskPatch()).eq("id", id),
        "Failed to restore task",
      );
      if (!success) return;
      fetchTasks();
      refreshDone();
      fetchArchived();
      toast.success("Task restored");
    } catch {
      toast.error("Failed to restore task");
    }
  };

  const openEditPanel = useCallback((task: Task) => {
    setTaskToEdit(task);
    setInitialDeadline(null);
    setIsPanelOpen(true);
  }, []);

  useEffect(() => {
    if (!openTaskId || loading) return;
    const task = tasks.find((t) => t.id === openTaskId);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (task) openEditPanel(task);
    void setOpenTaskId(null);
  }, [openTaskId, loading, tasks, openEditPanel, setOpenTaskId]);

  const openCreatePanelAt = (deadline: Date) => {
    setTaskToEdit(null);
    setInitialDeadline(deadline);
    setIsPanelOpen(true);
  };

  const openCreatePanel = () => {
    setTaskToEdit(null);
    setInitialDeadline(null);
    setIsPanelOpen(true);
  };

  const handleClosePanel = () => {
    setIsPanelOpen(false);
    setTimeout(() => {
      setTaskToEdit(null);
      setInitialDeadline(null);
    }, 300);
  };

  // One pass, memoised by input (PERF-15), for the clock's timezone and
  // moment so the server and the browser group the list the same way.
  const bucketed = useMemo(
    () => bucketTasks(tasks, categoryFilter, clock),
    [tasks, categoryFilter, clock],
  );

  const { overdue, today, upcoming, someday } = bucketed;

  const doCats = userSettings?.do_categories || DEFAULT_DO_CATEGORIES;
  const CATEGORIES = ["all", ...doCats];

  const inCalendar = viewMode === "calendar" && !showArchive;
  const week = weekOf(dateKey);
  const peaks = useMemo(
    () =>
      columnCounts(
        countByDate(
          tasks
            .filter(
              (t) => categoryFilter === "all" || t.category === categoryFilter,
            )
            .map((t) => t.deadline),
          deviceZone,
        ),
        dateKey,
        span,
      ),
    [tasks, categoryFilter, deviceZone, dateKey, span],
  );
  const todayInView =
    span === "month"
      ? todayKey.slice(0, 7) === dateKey.slice(0, 7)
      : week.includes(todayKey);
  const sky = skyFor(hourIn(clock.timeZone, new Date(clock.now)));

  const spanControl = (className?: string) => (
    <SegmentedControl<CalendarSpan>
      label="Calendar range"
      className={className}
      value={span}
      onChange={chooseSpan}
      options={[
        { label: "Day", value: "day" },
        { label: "Week", value: "week" },
        { label: "Month", value: "month" },
      ]}
    />
  );

  // Category filters: they scroll sideways on phones.
  const filters = (
    <div
      role="group"
      aria-label="Filter by category"
      className="-mx-4 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
    >
      {CATEGORIES.map((cat) => (
        <button
          key={cat}
          type="button"
          onClick={() => setCategoryFilter(cat)}
          aria-pressed={categoryFilter === cat}
          className={cn("chip shrink-0 capitalize", cat !== "all" && "chip-k")}
          style={
            cat === "all"
              ? undefined
              : ({
                  "--k": categoryInk(cat, userSettings?.do_category_colors),
                } as React.CSSProperties)
          }
        >
          {cat}
        </button>
      ))}
    </div>
  );

  const column = (title: string, list: Task[]) =>
    list.length > 0 || isBoardView ? (
      <Column
        key={title}
        title={title}
        tasks={list}
        completing={completing}
        completeTask={completeTask}
        openEditPanel={openEditPanel}
        fetchTasks={fetchTasks}
        newTaskIds={newTaskIds}
      />
    ) : null;
  const nearer = overdue.length + today.length > 0;
  const further = upcoming.length + someday.length > 0;

  return (
    <div
      className={cn(
        "do-body flex h-full flex-col",
        inCalendar ? "gap-1" : "gap-6",
      )}
    >
      {/* One tree for every view, so the tabs stay put (and keep the
          keyboard's place) while what's around them changes. */}
      <div className={inCalendar ? "week-scene" : undefined}>
        {inCalendar ? (
          <div className="cal-head">
            <WeekSky sky={sky} />
            <h1 className="home-title font-heading text-[var(--text-1)]">
              {monthTitle(dateKey, todayKey)}
            </h1>
            <div className="mt-1 mb-2 flex min-h-11 items-center gap-1">
              <p
                aria-live="polite"
                className="text-body mr-auto text-[var(--text-2)] md:mr-3"
              >
                {span === "week"
                  ? weekLabel(week)
                  : span === "day"
                    ? formatLongDate(new Date(`${dateKey}T12:00:00Z`), "UTC")
                    : `${peaks.reduce((a, b) => a + b, 0) || "Nothing"} due this month`}
              </p>
              {([-1, 1] as const).map((by) => (
                <button
                  key={by}
                  type="button"
                  onClick={() => setPickedDate(stepDate(dateKey, span, by))}
                  aria-label={`${by < 0 ? "Previous" : "Next"} ${span}`}
                  className="flex size-11 items-center justify-center rounded-full text-[var(--text-2)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-1)]"
                >
                  <UiIcon
                    size={20}
                    icon={by < 0 ? ChevronLeft : ChevronRight}
                  />
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPickedDate(null)}
                className="chip chip-quiet"
              >
                Today
              </button>
            </div>
          </div>
        ) : (
          <div>
            <DoTrail progress={day.progress} allDone={day.allDone} />
            <p className="do-count text-body text-[var(--text-2)]">
              {dayProgressLabel(day)}
            </p>
          </div>
        )}
        <div className="do-toolbar">
          <SegmentedControl
            look="tabs"
            options={[
              { label: "Board", value: "board" },
              { label: "Today", value: "today" },
              {
                label: "Calendar",
                value: "calendar",
                // PERF-20: fetch the calendar-view chunk on hover/focus so
                // switching to the calendar is already warm
                onMouseEnter: () => CalendarView.preload(),
                onFocus: () => CalendarView.preload(),
              },
            ]}
            value={viewMode}
            onChange={(val) => toggleViewMode(val)}
            label="Task view"
          />
          <div className="flex shrink-0 items-center gap-1 md:gap-2">
            {inCalendar && spanControl("max-md:hidden")}
            <button
              type="button"
              onClick={() => setShowArchive(!showArchive)}
              aria-pressed={showArchive}
              aria-label="Archive"
              className="chip chip-quiet max-md:!px-3"
            >
              <UiIcon className="size-[18px] md:hidden" icon={Archive} />
              <span className="hidden md:inline">Archive</span>
            </button>
            <Button
              variant="primary"
              aria-label="Add task"
              // PERF-20: start fetching the add-panel chunk on hover/focus
              // so the panel opens without paying the chunk transfer/eval
              // cost. Hover and focus never fire from a tap; touchstart
              // gives phones the same head start.
              onMouseEnter={() => TaskAddPanel.preload()}
              onFocus={() => TaskAddPanel.preload()}
              onTouchStart={() => TaskAddPanel.preload()}
              onClick={openCreatePanel}
              className="!h-11 !rounded-full max-md:!w-11 max-md:!px-0"
            >
              <UiIcon className="size-[18px]" icon={Plus} />
              <span className="hidden md:inline">Add task</span>
            </Button>
          </div>
        </div>
        {inCalendar ? (
          <WeekRange
            sky={sky}
            counts={peaks}
            today={todayInView ? weekdayOf(todayKey) : -1}
            columns={span === "month" ? undefined : "hours"}
            rise={span === "month" ? dateKey.slice(0, 7) : week[0]}
          />
        ) : (
          <div className="mt-4">{filters}</div>
        )}
      </div>

      {!showArchive && viewMode !== "calendar" && (
        <ContextualTip
          id="do_space"
          title="Sorted by deadline"
          description="Deadlines sort your tasks for you. Keep each one small enough to start today."
        />
      )}

      {loading ? (
        <PageSkeleton count={5} type="task" />
      ) : showArchive ? (
        <div className="space-y-3">
          <h2 className="font-heading text-[1.3125rem] leading-tight font-medium text-[var(--text-1)]">
            Archived tasks
          </h2>
          {archivedTasks.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No completed tasks yet"
              description="When you finish tasks, they will appear here in your archive."
              className="border-[var(--border-subtle)] bg-transparent"
            />
          ) : (
            archivedTasks
              .filter(
                (t) =>
                  categoryFilter === "all" || t.category === categoryFilter,
              )
              .map((task) => (
                <div key={task.id} className="task-card" data-state="done">
                  <span className="task-check checked">
                    <Enso size={33} />
                  </span>
                  <div className="is-done min-w-0 flex-1">
                    <p className="task-card-title">
                      <span className="task-title-strike">{task.title}</span>
                    </p>
                    <div className="task-meta">
                      <span>
                        Finished{" "}
                        {formatShortDateWithYear(
                          new Date(task.completed_at!),
                          clock.timeZone,
                        )}
                      </span>
                      {task.category && (
                        <span
                          className="label-chip capitalize"
                          style={
                            {
                              "--k": categoryInk(
                                task.category,
                                userSettings?.do_category_colors,
                              ),
                            } as React.CSSProperties
                          }
                        >
                          <i aria-hidden="true" />
                          {task.category}
                        </span>
                      )}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Restore ${task.title}`}
                    onClick={() => restoreTask(task.id)}
                  >
                    Restore
                  </Button>
                </div>
              ))
          )}
          {archiveHasMore && (
            <div className="flex justify-center pt-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setArchiveLimit((n) => n + ARCHIVE_PAGE)}
              >
                Show more
              </Button>
            </div>
          )}
        </div>
      ) : viewMode === "calendar" ? (
        <CalendarView
          tasks={tasks}
          onEditTask={openEditPanel}
          onCreateTaskAt={openCreatePanelAt}
          categoryFilter={categoryFilter}
          span={span}
          onSpan={chooseSpan}
          date={calendarDate}
          onDate={(date) => setPickedDate(date && localKey(date))}
          spanControl={spanControl("segmented-fill")}
          filters={filters}
        />
      ) : viewMode === "today" ? (
        <div className={cn("do-columns", !isBoardView && "do-columns-single")}>
          {column("Earlier", overdue)}
          {column("Today", today)}
          {overdue.length === 0 && today.length === 0 && (
            <EmptyState
              mark={
                <Enso
                  size={88}
                  draw
                  className="text-[var(--text-1)]"
                  dotClassName="text-[var(--accent)]"
                />
              }
              title="You're all caught up"
              description="Nothing is due today. Add a task or plan tomorrow."
              pointer={
                // BUG-08 / CONF-10 (Option C): thin pointer to the global trash
                <Link
                  href="/trash?filter=item"
                  className="underline underline-offset-2 hover:text-[var(--color-accent)]"
                >
                  <UiIcon
                    className="mr-1 inline h-3 w-3 align-[-2px]"
                    icon={Trash2}
                  />
                  Check the trash for deleted tasks
                </Link>
              }
              className="md:col-span-2"
              action={
                <Button
                  variant="primary"
                  onClick={openCreatePanel}
                  className="gap-2"
                >
                  <UiIcon size={16} icon={Plus} /> Add task
                </Button>
              }
            />
          )}
        </div>
      ) : (
        <div
          className={cn(
            "do-columns",
            isBoardView
              ? "do-columns-board"
              : !(nearer && further) && "do-columns-single",
          )}
        >
          {isBoardView ? (
            <>
              {column("Earlier", overdue)}
              {column("Today", today)}
              {column("Upcoming", upcoming)}
              {column("Someday", someday)}
            </>
          ) : (
            <>
              {/* What's here now on the left, what comes later beside it. */}
              {nearer && (
                <div className="space-y-8">
                  {column("Earlier", overdue)}
                  {column("Today", today)}
                </div>
              )}
              {further && (
                <div className="space-y-8">
                  {column("Upcoming", upcoming)}
                  {column("Someday", someday)}
                </div>
              )}
            </>
          )}
          {overdue.length === 0 &&
            today.length === 0 &&
            upcoming.length === 0 &&
            someday.length === 0 && (
              <EmptyState
                icon={Wind}
                title="You're all caught up"
                description="No tasks match this view. Add one to get started."
                className="md:col-span-2 xl:col-span-4"
                action={
                  <Button
                    variant="primary"
                    onClick={openCreatePanel}
                    className="mx-auto gap-2"
                  >
                    <UiIcon size={16} icon={Plus} /> Add task
                  </Button>
                }
              />
            )}
        </div>
      )}

      <TaskAddPanel
        isOpen={isPanelOpen}
        onClose={handleClosePanel}
        onTaskAdded={fetchTasks}
        taskToEdit={taskToEdit}
        initialDeadline={initialDeadline}
      />

      {remindedTask && (
        <ReminderSheet
          task={remindedTask}
          onClose={() => void setRemindId(null)}
          onOpenTask={openEditPanel}
          onDone={(id) => void completeTask(null, id)}
        />
      )}
    </div>
  );
}
