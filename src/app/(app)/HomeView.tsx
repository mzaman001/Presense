"use client";

import { removeTaskFromCaches, type TaskRecord } from "@/lib/task-cache";
import { useUserId } from "@/components/providers/SessionProvider";
import { Suspense, use, useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  Play,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  CalendarDays,
  Inbox,
  Save,
} from "lucide-react";
import { m, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { TaskAddPanel } from "@/components/features/TaskAddPanelLazy";
import { useRealtime } from "@/hooks/useRealtime";
import { ContextualTip } from "@/components/ui/ContextualTip";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
// INFRA-19: all status writes on entity tables go through item-lifecycle.ts
import { completeTaskPatch, uncompleteTaskPatch } from "@/lib/item-lifecycle";
import { COMPLETE_HOLD_MS } from "@/lib/constants";
import { useHaptics } from "@/hooks/useHaptics";
import { Enso } from "@/components/ui/Enso";
import { isStuck } from "@/lib/stuck-tasks";
import { useAppStore } from "@/store/useAppStore";
import { useShallow } from "zustand/shallow"; // PERF-14: partial subscription
import { Button } from "@/components/ui/button";
import { Icon as UiIcon } from "@/components/ui/Icon";
import {
  fetchDashboardRows,
  plannedDaysIn,
  summarizeDashboard,
  type DashboardRows,
} from "@/lib/dashboard";
import { Skeleton } from "@/components/ui/Skeleton";
import { Landscape } from "@/components/ui/Landscape";
import { ENSO_BRUSH_SMALL } from "@/components/ui/enso-brush-small";
import { skyFor } from "@/lib/sky";
import { PomodoroTimer } from "@/components/layout/DynamicModals";
import { greetingFor, hourIn } from "@/lib/greeting";
import { preloadRitualOverlay } from "@/components/layout/RitualOverlayDynamic";
import type { Clock as ListClock } from "@/lib/do-buckets";
import {
  DisplayClockProvider,
  useDisplayClock,
  useLiveClock,
} from "@/lib/display-clock";
import {
  addDaysKey,
  dateKeyIn,
  deviceTimeZone,
  formatLongDate,
  formatShortDate,
  formatShortDateWithYear,
  weekdayIndexIn,
} from "@/lib/zoned-date";
import { appendThreadEntry } from "@/lib/think-threads";

/** Shared with Do and TaskCard — one generated shape, not a local copy. */
type TaskItem = TaskRecord;

/* @todo: Untyped usage justified per TOOL-01 */
function RitualStatusBadge({
  userSettings,
  plannedDays,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  userSettings: any;
  /** Days with a morning plan in the last 7 (a rolling count, not a streak). */
  plannedDays: number;
}) {
  const setActiveRitual = useAppStore((s) => s.setActiveRitual);
  // Today in the page's timezone, so the server and browser agree.
  const clock = useDisplayClock();
  const todayStr = dateKeyIn(new Date(clock.now), clock.timeZone);
  const morningDone = userSettings?.last_ritual_date === todayStr;
  const eveningDone = userSettings?.last_evening_ritual_date === todayStr;
  const shutdownTime = userSettings?.shutdown_time || "17:00:00";
  const shutdownHour = shutdownTime.split(":")[0];
  const shutdownAmPm =
    parseInt(shutdownHour) >= 12
      ? `${parseInt(shutdownHour) === 12 ? 12 : parseInt(shutdownHour) - 12} PM`
      : `${parseInt(shutdownHour)} AM`;

  if (morningDone && eveningDone) {
    return (
      <div className="text-ui inline-flex items-center gap-1.5 font-medium text-[var(--text-1)]">
        <UiIcon
          className="h-3.5 w-3.5 text-[var(--accent-text)]"
          icon={CheckCircle2}
        />{" "}
        Day complete. Great work today
        {plannedDays > 1 && (
          <span className="ml-1">
            · planned {plannedDays} of the last 7 days
          </span>
        )}
      </div>
    );
  }

  if (morningDone) {
    return (
      <div className="text-ui inline-flex items-center gap-1.5 text-[var(--text-2)]">
        <UiIcon
          className="h-3.5 w-3.5 text-[var(--accent)]"
          icon={CheckCircle2}
        />{" "}
        Day planned <span aria-hidden="true">·</span> Evening review at{" "}
        {shutdownAmPm}
        {plannedDays > 1 && (
          <span className="ml-1">
            · planned {plannedDays} of the last 7 days
          </span>
        )}
      </div>
    );
  }

  return (
    <button
      onClick={() => setActiveRitual("morning")}
      onPointerEnter={preloadRitualOverlay}
      onFocus={preloadRitualOverlay}
      className="text-ui group inline-flex min-h-11 items-center gap-1.5 text-left font-medium text-[var(--text-1)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:decoration-current"
    >
      <UiIcon
        className="h-3.5 w-3.5 text-[var(--accent-text)]"
        icon={Sparkles}
      />{" "}
      You haven&apos;t planned your day yet
      <UiIcon
        className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
        icon={ArrowRight}
      />
    </button>
  );
}

/** Rendered on the server so Home's first paint has real text. */
export interface HomeHeader {
  greeting: string;
  firstName: string;
  /** The Evening review time, e.g. "6 PM". */
  eveningReview: string;
}

/**
 * The header and the tip need no rows, so they paint with the page; only the
 * dashboard body (and the ritual badge) wait for the rows the server
 * streams. When the whole view waited, Home's largest paint was the tip,
 * held back until every dashboard query had returned (3.6–4.5 s measured
 * locally on 2026-10-13, the skeleton showing until then).
 */
export function HomeView({
  rowsPromise,
  header,
  clock: serverClock,
}: {
  rowsPromise: Promise<DashboardRows | null>;
  header: HomeHeader;
  /** The saved timezone and request time the server drew Home with. */
  clock: Required<ListClock>;
}) {
  // Home is drawn on the server in the saved timezone; the browser's first
  // render reuses that clock so hydration matches, then follows the device
  // (or the user's chosen zone when automatic timezone is off).
  const { savedZone, automatic } = useAppStore(
    useShallow((s) => ({
      savedZone: s.userSettings.timezone,
      automatic: s.userSettings.timezone_auto !== false,
    })),
  );
  const clock = useLiveClock(serverClock, () =>
    automatic || !savedZone ? deviceTimeZone() : savedZone,
  );
  const [showReview, setShowReview] = useState(false);
  return (
    <DisplayClockProvider clock={clock}>
      <div className="relative space-y-8">
        <Landscape
          place="home"
          sky={skyFor(hourIn(clock.timeZone, new Date(clock.now)))}
        />
        <HomeHeaderBar
          header={header}
          clock={clock}
          showReview={showReview}
          onCloseReview={() => setShowReview(false)}
          badge={
            <Suspense fallback={null}>
              <StreamedRitualBadge rowsPromise={rowsPromise} clock={clock} />
            </Suspense>
          }
        />

        <ContextualTip
          id="home"
          title="You're all set"
          description={`Quick Capture takes anything, typed, spoken or shared from another app. Your Evening review opens at ${header.eveningReview}. And there are no streaks here: miss a day and nothing breaks.`}
        />

        <Suspense fallback={<HomeSkeleton />}>
          <StreamedDashboard
            rowsPromise={rowsPromise}
            clock={clock}
            showReview={showReview}
            onShowReview={() => {
              setShowReview(true);
              window.scrollTo({ top: 0 });
            }}
          />
        </Suspense>
      </div>
    </DisplayClockProvider>
  );
}

/**
 * The rows the server streamed on a cold load, or undefined when the client
 * cache already has them (a return visit renders from it at once).
 */
function useStreamedRows(rowsPromise: Promise<DashboardRows | null>) {
  const queryClient = useQueryClient();
  return queryClient.getQueryData<DashboardRows>(["dashboard"])
    ? undefined
    : (use(rowsPromise) ?? undefined);
}

function useDashboardRows(serverRows: DashboardRows | undefined) {
  const userId = useUserId();
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: () => fetchDashboardRows(createClient(), userId),
    initialData: serverRows,
  });
}

// The two Streamed* wrappers only resolve the rows and render a child with
// plain data, so no hook sits after a suspending use() (see DoView).
function StreamedDashboard({
  rowsPromise,
  clock,
  showReview,
  onShowReview,
}: {
  rowsPromise: Promise<DashboardRows | null>;
  clock: ListClock;
  showReview: boolean;
  onShowReview: () => void;
}) {
  const serverRows = useStreamedRows(rowsPromise);
  return (
    <HomeDashboard
      serverRows={serverRows}
      clock={clock}
      showReview={showReview}
      onShowReview={onShowReview}
    />
  );
}

function StreamedRitualBadge({
  rowsPromise,
  clock,
}: {
  rowsPromise: Promise<DashboardRows | null>;
  clock: ListClock;
}) {
  const serverRows = useStreamedRows(rowsPromise);
  return <HomeRitualBadge serverRows={serverRows} clock={clock} />;
}

function HomeRitualBadge({
  serverRows,
  clock,
}: {
  serverRows: DashboardRows | undefined;
  clock: ListClock;
}) {
  const userSettings = useAppStore((s) => s.userSettings);
  const { data: rows } = useDashboardRows(serverRows);
  if (!rows) return null;
  return (
    <RitualStatusBadge
      userSettings={userSettings}
      plannedDays={plannedDaysIn(rows, clock)}
    />
  );
}

function HomeHeaderBar({
  header,
  clock,
  showReview,
  onCloseReview,
  badge,
}: {
  header: HomeHeader;
  clock: ListClock;
  showReview: boolean;
  onCloseReview: () => void;
  badge: React.ReactNode;
}) {
  const displayName = useAppStore((s) => s.userSettings?.display_name);
  // From the page's clock: the server's (the same as header.greeting) on the
  // first render, so it matches the HTML, then the device's.
  const greeting = greetingFor(hourIn(clock.timeZone, new Date(clock.now)));
  const firstName = displayName?.split(" ")[0] || header.firstName;
  return (
    <header
      data-falls=""
      className="flex min-h-[204px] flex-col items-start md:min-h-[250px]"
    >
      <h1 className="home-title font-heading max-w-[11em] text-[var(--text-1)] md:max-w-none">
        {greeting}
        {firstName ? `, ${firstName}` : ""}
      </h1>
      <p className="text-body mt-2 text-[var(--text-2)]">
        {formatLongDate(new Date(clock.now), clock.timeZone)}
      </p>
      {/* Height reserved: the badge needs the data, and appearing
          later must not push the page down. */}
      <div className="flex min-h-11 max-w-[17rem] items-center md:max-w-none">
        {badge}
      </div>
      {showReview && (
        <Button variant="secondary" onClick={onCloseReview} className="mt-auto">
          Back to Home
        </Button>
      )}
    </header>
  );
}

/** The dashboard's own shapes, in lines: the page underneath has no boxes. */
function HomeSkeleton() {
  return (
    <div className="grid gap-10 md:grid-cols-2 md:gap-x-16">
      <div className="space-y-4">
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-11 w-36 rounded-full" />
      </div>
      <div className="space-y-6">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-4">
            <Skeleton className="size-6 rounded-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/** How much of a day's circle is painted: a full circle at four or more. */
const inkFor = (effort: number) =>
  effort <= 0 ? 0 : Math.min(372, 72 + effort * 75);

/**
 * The week as seven brush circles, painted by what each day held. An empty
 * day is only a faint circle: nothing is broken or lost.
 */
function WeekRings({ effort, today }: { effort: number[]; today: number }) {
  return (
    <>
      {/* One copy of the brush for all seven. */}
      <svg width="0" height="0" aria-hidden="true" className="absolute">
        <symbol id="week-brush" viewBox="0 0 100 100" overflow="visible">
          <path d={ENSO_BRUSH_SMALL} />
        </symbol>
      </svg>
      <ol className="flex max-w-md justify-between">
        {effort.map((held, i) => (
          <li
            key={DAYS[i]}
            aria-current={i === today ? "date" : undefined}
            className="flex flex-col items-center gap-1.5"
          >
            <span className="relative block size-9 text-[var(--text-1)]">
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                className="week-ring week-ring-ghost absolute inset-0"
              >
                <use href="#week-brush" />
              </svg>
              {held > 0 && (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 100 100"
                  className="week-ring week-ring-ink absolute inset-0"
                  style={
                    { "--enso-p": `${inkFor(held)}deg` } as React.CSSProperties
                  }
                >
                  <use href="#week-brush" />
                </svg>
              )}
              {i === today && (
                <span className="absolute inset-0 m-auto size-1.5 rounded-full bg-[var(--accent)]" />
              )}
            </span>
            <span aria-hidden="true" className="text-meta text-[var(--text-3)]">
              {DAYS[i][0]}
            </span>
            <span className="sr-only">
              {DAYS[i]}: {held === 0 ? "nothing logged" : `${held} done`}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function HomeDashboard({
  serverRows,
  clock,
  showReview,
  onShowReview,
}: {
  serverRows: DashboardRows | undefined;
  clock: ListClock;
  showReview: boolean;
  onShowReview: () => void;
}) {
  const userId = useUserId();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const { userSettings, setActiveTimer } = useAppStore(
    useShallow((s) => ({
      userSettings: s.userSettings,
      setActiveTimer: s.setActiveTimer,
    })),
  );

  const [taskToEdit, setTaskToEdit] = useState<TaskItem | null>(null);
  const [isTaskPanelOpen, setIsTaskPanelOpen] = useState(false);
  // FEAT-01 (Aug 17, 2026): optional weekly reflection, persisted
  // per week into a pinned "Weekly Note" thread — same storage
  // pattern as RitualOverlay's daily note.
  const [weeklyReflection, setWeeklyReflection] = useState("");
  const [completing, setCompleting] = useState<string | null>(null);
  const haptics = useHaptics();

  const {
    data: rows,
    isLoading: loading,
    isError,
    isFetching,
    refetch,
  } = useDashboardRows(serverRows);
  // Week, day and planned-day boundaries in the clock's timezone, so the
  // server can draw Home with its data (it used to wait for hydration).
  const dashboardData = useMemo(
    () => (rows ? summarizeDashboard(rows, clock) : undefined),
    [rows, clock],
  );

  const {
    tasks = [],
    inboxItems = [],
    activeTasksCount = 0,
    doneTasks = [],
    pomodorosThisWeek = 0,
    doneTasksLastWeek = [],
    focusMinutesThisWeek = 0,
    focusMinutesLastWeek = 0,
    dayCounts = [],
    dayEffort = [],
    todayIndex = -1,
    plannedDays = 0,
  } = dashboardData || {};

  // Same feel as the Do page: haptic + completion moment straight away, the
  // row leaves once it has played, and the write happens underneath. This
  // used to wait for the write and a nine-query dashboard refetch before
  // anything moved, with no haptic at all.
  const completeTask = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (completing) return;
    setCompleting(id);
    haptics.success();
    const removed: { rollback?: () => void } = {};
    const removal = setTimeout(() => {
      removed.rollback = removeTaskFromCaches(queryClient, id);
      setCompleting(null);
    }, COMPLETE_HOLD_MS);
    try {
      const { error } = await supabase
        .from("items")
        .update(completeTaskPatch())
        .eq("id", id);
      if (error) throw error;
      toast.success("Task completed", {
        duration: 5000,
        action: {
          label: "Undo",
          onClick: async () => {
            const { error: undoError } = await supabase
              .from("items")
              .update(uncompleteTaskPatch())
              .eq("id", id);
            if (undoError) {
              toast.error("Couldn't restore the task");
              return;
            }
            void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
            void queryClient.invalidateQueries({ queryKey: ["tasks"] });
          },
        },
      });
      void queryClient.invalidateQueries(
        { queryKey: ["dashboard"] },
        { cancelRefetch: false },
      );
    } catch {
      clearTimeout(removal);
      removed.rollback?.();
      setCompleting(null);
      haptics.error();
      toast.error("Failed to complete task");
    }
  };

  // FEAT-01: persist the week's reflection into a pinned thread,
  // matching RitualOverlay's daily-note pattern (threads entries array).
  const saveWeeklyReflection = async () => {
    const text = weeklyReflection.trim();
    if (!text) return;
    // Monday-start week label, e.g. "Aug 10 – Aug 16" (existing notes are
    // found by this exact title).
    const { mon, sun } = weekEnds();
    const label = `${formatShortDate(mon, "UTC")} – ${formatShortDate(sun, "UTC")}`;
    const title = `Weekly Note: ${label}`;
    const { data: existing, error: selError } = await supabase
      .from("threads")
      .select("id, entries")
      .eq("title", title)
      .eq("user_id", userId)
      .eq("status", "active")
      .limit(1);
    /* @todo: Untyped usage justified per TOOL-01 */

    if (selError) {
      toast.error("Failed to save reflection");
      return;
    }
    const entry: { text: string; created_at: string } = {
      text,
      created_at: new Date().toISOString(),
    };
    /* @todo: Untyped usage justified per TOOL-01 */

    let threadId: string | null = null;
    if (existing && existing.length > 0) {
      threadId = existing[0].id;
      const prev: { text: string; created_at: string }[] =
        (existing[0].entries as { text: string; created_at: string }[]) || [];
      if (prev.some((e) => e.text === text)) {
        toast.info("Reflection already saved for this week");
        setWeeklyReflection("");
        return;
      }
      try {
        // Appended on the server, not rebuilt from this copy of the list.
        await appendThreadEntry(supabase, threadId, entry);
      } catch {
        toast.error("Failed to save reflection");
        return;
      }
    } else {
      const { data, error } = await supabase
        .from("threads")
        .insert({
          user_id: userId,
          title,
          color_accent: "#e3875f",
          is_pinned: true,
          entries: [entry],
        })
        .select("id")
        .single();
      if (error || !data) {
        toast.error("Failed to save reflection");
        return;
      }
      threadId = data.id;
    }
    toast.success("Weekly reflection saved");
    setWeeklyReflection("");
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  // FEAT-01: this week's Monday and Sunday in the clock's timezone, for the
  // reflection's week label. Calendar dates at UTC noon, formatted in UTC,
  // so they read as those dates on the server and in any browser.
  const weekEnds = () => {
    const today = dateKeyIn(new Date(clock.now), clock.timeZone);
    const monday = addDaysKey(
      today,
      -weekdayIndexIn(new Date(clock.now), clock.timeZone),
    );
    const day = (key: string) => new Date(`${key}T12:00:00Z`);
    return { mon: day(monday), sun: day(addDaysKey(monday, 6)) };
  };

  const refreshData = () =>
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });

  // Already invalidates ["dashboard"] in useRealtime.
  useRealtime("items");

  /** "Not today": hides the task until this time tomorrow, with Undo. */
  const snooze = async (task: TaskItem) => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    const snoozedTask = task;

    // Save current states for rollback
    const previousDashboard = queryClient.getQueryData(["dashboard"]);
    const previousTasks = queryClient.getQueryData(["tasks"]);

    // Optimistic UI updates
    /* @todo: Untyped usage justified per TOOL-01 */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryClient.setQueryData(["dashboard"], (old: any) => {
      if (!old) return old;
      return {
        ...old,
        /* @todo: Untyped usage justified per TOOL-01 */
        tasks: old.tasks.filter(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (t: any) => t.id !== snoozedTask.id,
        ),
      };
    });
    /* @todo: Untyped usage justified per TOOL-01 */
    queryClient.setQueryData(
      ["tasks"],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (old: any[] | undefined) =>
        old?.filter((t) => t.id !== snoozedTask.id) ?? [],
    );

    try {
      useAppStore.getState().markMutation();
      const { error } = await supabase
        .from("items")
        .update({ snoozed_until: tomorrow.toISOString() })
        .eq("id", snoozedTask.id);
      if (error) throw error;

      queryClient.invalidateQueries({
        queryKey: ["dashboard"],
      });
      queryClient.invalidateQueries({ queryKey: ["tasks"] });

      toast.success("Snoozed until tomorrow", {
        duration: 8000,
        action: {
          label: "Undo",
          onClick: async () => {
            const currentDashboard = queryClient.getQueryData(["dashboard"]);
            const currentTasks = queryClient.getQueryData(["tasks"]);

            // Optimistic restore (put task back)
            /* @todo: Untyped usage justified per TOOL-01 */
            queryClient.setQueryData(
              ["dashboard"],
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (old: any) => {
                if (!old) return old;
                return {
                  ...old,
                  tasks: [
                    ...old.tasks,
                    { ...snoozedTask, snoozed_until: null },
                  ],
                };
              },
            );
            /* @todo: Untyped usage justified per TOOL-01 */
            queryClient.setQueryData(
              ["tasks"],
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (old: any[] | undefined) =>
                old ? [...old, { ...snoozedTask, snoozed_until: null }] : [],
            );

            try {
              useAppStore.getState().markMutation();
              const { error: undoError } = await supabase
                .from("items")
                .update({ snoozed_until: null })
                .eq("id", snoozedTask.id);
              if (undoError) throw undoError;

              queryClient.invalidateQueries({
                queryKey: ["dashboard"],
              });
              queryClient.invalidateQueries({
                queryKey: ["tasks"],
              });
              toast.success("Snooze reversed");
            } catch {
              // Rollback undo
              queryClient.setQueryData(["dashboard"], currentDashboard);
              queryClient.setQueryData(["tasks"], currentTasks);
              toast.error("Failed to undo snooze");
            }
          },
        },
      });
    } catch {
      // Rollback snooze
      queryClient.setQueryData(["dashboard"], previousDashboard);
      queryClient.setQueryData(["tasks"], previousTasks);
      toast.error("Failed to snooze task");
    }
  };

  const primaryTask = tasks.length > 0 ? tasks[0] : null;

  const sessionMinutes = userSettings?.pomodoro_duration || 25;
  const startFocus = (how: { autoStart?: boolean; minutes?: number }) => {
    if (!primaryTask) return;
    setActiveTimer({
      taskId: primaryTask.id,
      taskTitle: primaryTask.title,
      firstStep: primaryTask.first_step,
      ...how,
    });
  };

  let heroReason = "Earliest deadline";
  if (primaryTask) {
    // Dates as "Oct 3" in the page's timezone: the browser's own locale
    // (e.g. 3/10/2026 vs 10/3/2026) would differ from the server's.
    const deadline = primaryTask.deadline
      ? new Date(primaryTask.deadline)
      : null;
    if (deadline && deadline.getTime() < clock.now) {
      heroReason = `Carried over from ${formatShortDate(deadline, clock.timeZone)}`;
    } else if (primaryTask.priority === 1) {
      heroReason = "Highest priority";
    } else if (deadline) {
      const hours = (deadline.getTime() - clock.now) / 3600000;
      if (hours < 3 && hours > 0)
        heroReason = `Due in ${Math.round(hours)} hours`;
      else heroReason = `Due ${formatShortDate(deadline, clock.timeZone)}`;
    }
  }
  return (
    <>
      {loading ? (
        <HomeSkeleton />
      ) : !rows && isError ? (
        <div role="alert" className="flex flex-col items-start gap-4 py-6">
          <h2 className="home-focus font-heading text-[var(--text-1)]">
            Your day didn&apos;t load
          </h2>
          <p className="text-body text-[var(--text-2)]">
            Nothing is lost. Check your connection and try again.
          </p>
          <Button onClick={() => void refetch()} disabled={isFetching}>
            {isFetching ? "Trying…" : "Try again"}
          </Button>
        </div>
      ) : showReview ? (
        <div className="space-y-6">
          <GlassCard className="flex items-center gap-3 p-4">
            <UiIcon
              className="h-4 w-4 text-[var(--accent)]"
              icon={CalendarDays}
            />
            <div className="text-sm font-medium text-[var(--color-text-1)]">
              {(() => {
                const { mon, sun } = weekEnds();
                return `${formatShortDate(mon, "UTC")} – ${formatShortDateWithYear(sun, "UTC")}`;
              })()}
              <span className="ml-2 font-normal text-[var(--color-text-3)]">
                Week in Review
              </span>
            </div>
          </GlassCard>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* FEAT-01: this vs last week, neutral tone — a dip is
                  information, never a rebuke. */}
            <GlassCard className="p-5">
              <div className="text-xs tracking-wider text-[var(--color-text-3)] uppercase">
                Tasks Completed
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-3xl font-light text-[var(--color-text-1)]">
                  {doneTasks.length}
                </span>
                <span className="text-xs text-[var(--color-text-3)]">
                  {doneTasks.length > doneTasksLastWeek.length
                    ? `${doneTasks.length - doneTasksLastWeek.length} more than last week`
                    : doneTasks.length < doneTasksLastWeek.length
                      ? `${doneTasksLastWeek.length - doneTasks.length} fewer than last week`
                      : "same as last week"}
                </span>
              </div>
            </GlassCard>
            <GlassCard className="p-5">
              <div className="text-xs tracking-wider text-[var(--color-text-3)] uppercase">
                Focus Time
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-3xl font-light text-[var(--color-text-1)]">
                  {Math.floor(focusMinutesThisWeek / 60)}h{" "}
                  {focusMinutesThisWeek % 60}m
                </span>
                <span className="text-xs text-[var(--color-text-3)]">
                  {focusMinutesThisWeek > focusMinutesLastWeek
                    ? `${focusMinutesThisWeek - focusMinutesLastWeek} min more than last week`
                    : focusMinutesThisWeek < focusMinutesLastWeek
                      ? `${focusMinutesLastWeek - focusMinutesThisWeek} min fewer than last week`
                      : "same as last week"}
                </span>
              </div>
            </GlassCard>
          </div>
          <GlassCard className="p-5">
            <div className="mb-3 text-xs tracking-wider text-[var(--color-text-3)] uppercase">
              When you got things done
            </div>
            <div className="flex items-end gap-1.5">
              {dayCounts.map((count, i) => {
                const labels = [
                  "Mon",
                  "Tue",
                  "Wed",
                  "Thu",
                  "Fri",
                  "Sat",
                  "Sun",
                ];
                const max = Math.max(1, ...dayCounts);
                const h = Math.max(4, Math.round((count / max) * 56));
                return (
                  <div
                    key={labels[i]}
                    className="flex flex-1 flex-col items-center gap-1.5"
                  >
                    <div
                      className="w-full rounded-sm bg-[var(--accent)]/25"
                      style={{ height: count > 0 ? h : 4 }}
                    />
                    <span className="text-caption text-[var(--text-3)]">
                      {labels[i]}
                    </span>
                  </div>
                );
              })}
            </div>
            {doneTasks.length === 0 && (
              <p className="mt-3 text-xs text-[var(--color-text-3)]">
                No completions this week yet — data appears here as tasks are
                finished.
              </p>
            )}
          </GlassCard>
          <GlassCard className="p-5">
            <div className="mb-3 text-xs tracking-wider text-[var(--color-text-3)] uppercase">
              Reflection{" "}
              <span className="font-normal tracking-normal normal-case">
                (optional — write if you want to)
              </span>
            </div>
            <textarea
              value={weeklyReflection}
              onChange={(e) => setWeeklyReflection(e.target.value)}
              placeholder="What went well this week? What would you like to change?"
              rows={3}
              className="w-full resize-none rounded-lg border border-[var(--color-border)] bg-transparent px-3 py-2 text-sm text-[var(--color-text-1)] placeholder:text-[var(--color-text-3)] focus:border-[var(--accent)]/50 focus:outline-none"
            />
            <div className="mt-3 flex justify-end">
              <button
                onClick={saveWeeklyReflection}
                disabled={!weeklyReflection.trim()}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                  weeklyReflection.trim()
                    ? "bg-[var(--accent)]/15 text-[var(--accent)] hover:bg-[var(--accent)]/25"
                    : "cursor-not-allowed text-[var(--color-text-3)]/50",
                )}
              >
                <UiIcon className="h-3.5 w-3.5" icon={Save} /> Save reflection
              </button>
            </div>
          </GlassCard>
          <h2 className="mb-4 text-xl font-semibold text-[var(--color-text-1)]">
            Completed This Week
          </h2>
          {doneTasks.length === 0 ? (
            <GlassCard className="border-dashed p-8 text-center text-[var(--color-text-3)]">
              No tasks completed in the last 7 days.
            </GlassCard>
          ) : (
            /* @todo: Untyped usage justified per TOOL-01 */
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            doneTasks.map((task: any) => (
              <GlassCard
                key={task.id}
                className="flex items-center justify-between p-4 opacity-80"
              >
                <div>
                  <h4 className="text-card-title text-[var(--text-1)] line-through">
                    {task.title}
                  </h4>
                  <p className="mt-0.5 text-xs text-[var(--color-text-3)]">
                    Completed{" "}
                    {task.completed_at
                      ? formatShortDate(
                          new Date(task.completed_at),
                          clock.timeZone,
                        )
                      : ""}
                  </p>
                </div>
                <UiIcon
                  className="h-5 w-5 text-[var(--color-do)]"
                  icon={CheckCircle2}
                />
              </GlassCard>
            ))
          )}
        </div>
      ) : (
        <div className="grid gap-x-16 gap-y-12 md:grid-cols-2 md:grid-rows-[auto_1fr] lg:gap-x-24">
          <section data-falls="" aria-label="Focus now">
            {primaryTask ? (
              <>
                <h2 className="home-focus font-heading text-[var(--text-1)]">
                  {primaryTask.title}
                </h2>
                {primaryTask.first_step && (
                  <p className="text-body-lg mt-3 max-w-prose text-[var(--text-2)]">
                    Start small: {primaryTask.first_step}
                  </p>
                )}
                <p className="text-ui mt-2 text-[var(--text-3)]">
                  {heroReason}
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-x-1 gap-y-2">
                  <Button
                    onClick={() => startFocus({ autoStart: true })}
                    onPointerEnter={PomodoroTimer.preload}
                    onPointerDown={PomodoroTimer.preload}
                    onFocus={PomodoroTimer.preload}
                    className="mr-1 h-12 rounded-full px-5 sm:mr-3 sm:px-6 md:h-12"
                  >
                    <UiIcon className="h-4 w-4 fill-current" icon={Play} />
                    Start {sessionMinutes} min
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      startFocus({ minutes: sessionMinutes > 5 ? 5 : 2 })
                    }
                    onPointerEnter={PomodoroTimer.preload}
                    onFocus={PomodoroTimer.preload}
                    className="rounded-full px-2.5 sm:px-3.5 md:h-11"
                  >
                    Shorter
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => void snooze(primaryTask)}
                    className="rounded-full px-2.5 sm:px-3.5 md:h-11"
                  >
                    Not today
                  </Button>
                  {/* Offered at the moment of putting it off again, never
                        pushed: the stuck-task help (What's in the way?). */}
                  {isStuck(primaryTask) && (
                    <Button
                      variant="ghost"
                      onClick={() =>
                        useAppStore.getState().setStuckHelpTask(primaryTask)
                      }
                      className="rounded-full px-2.5 text-[var(--accent-text)] sm:px-3.5 md:h-11"
                    >
                      What&apos;s in the way?
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <>
                <h2 className="home-focus font-heading text-[var(--text-1)]">
                  Nothing needs you
                </h2>
                <p className="text-body-lg mt-3 text-[var(--text-2)]">
                  No active tasks. Take a breath.
                </p>
              </>
            )}
          </section>

          {userSettings?.daily_briefing !== false && (
            <section
              data-falls=""
              aria-labelledby="home-next"
              className="md:col-start-2 md:row-span-2 md:row-start-1"
            >
              <div className="flex items-center justify-between gap-4">
                <h2
                  id="home-next"
                  className="text-section-title text-[var(--text-1)]"
                >
                  Up next
                </h2>
                <Link
                  href="/do"
                  className="text-ui -mr-3 inline-flex min-h-11 items-center rounded-full px-3 font-medium text-[var(--text-2)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-1)]"
                >
                  {activeTasksCount > 6
                    ? `View all ${activeTasksCount}`
                    : "View all"}
                </Link>
              </div>
              <ul className="divide-y divide-[var(--border-subtle)]">
                <AnimatePresence initial={false} mode="popLayout">
                  {tasks.slice(1, 6).map((task) => (
                    <m.li
                      key={task.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{
                        opacity: 0,
                        x: -16,
                        transition: { duration: 0.2, ease: [0.4, 0, 1, 1] },
                      }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                      className="flex items-center gap-4"
                    >
                      <button
                        type="button"
                        onClick={(e) => completeTask(e, task.id)}
                        aria-label={`Complete ${task.title}`}
                        aria-pressed={completing === task.id}
                        className={cn(
                          "task-check !mt-0",
                          completing === task.id && "checked",
                        )}
                      >
                        {completing === task.id && <Enso size={28} draw />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTaskToEdit(task);
                          setIsTaskPanelOpen(true);
                        }}
                        className={cn(
                          "group min-h-16 min-w-0 flex-1 py-3 text-left",
                          completing === task.id && "is-done",
                        )}
                      >
                        <span className="text-card-title line-clamp-2 text-[var(--text-1)] transition-colors group-hover:text-[var(--accent-text)]">
                          <span className="task-title-strike">
                            {task.title}
                          </span>
                        </span>
                        {(task.first_step || task.deadline) && (
                          <span className="text-ui mt-0.5 block truncate text-[var(--text-3)]">
                            {task.first_step ||
                              formatShortDate(
                                new Date(task.deadline!),
                                clock.timeZone,
                              )}
                          </span>
                        )}
                      </button>
                    </m.li>
                  ))}
                </AnimatePresence>
              </ul>
              {tasks.length <= 1 && (
                <p className="text-body py-4 text-[var(--text-3)]">
                  Nothing else waiting. Enjoy the quiet.
                </p>
              )}
              {inboxItems.length > 0 && (
                <Link
                  href="/inbox"
                  className="text-body mt-4 -ml-3 inline-flex min-h-11 items-center gap-2.5 rounded-full px-3 text-[var(--text-2)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-1)]"
                >
                  <UiIcon size={18} strokeWidth={1.5} icon={Inbox} />
                  {inboxItems.length === 1
                    ? "1 thought to sort"
                    : `${inboxItems.length} thoughts to sort`}
                </Link>
              )}
            </section>
          )}

          <section
            data-falls=""
            aria-labelledby="home-week"
            className="md:col-start-1"
          >
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2
                id="home-week"
                className="text-section-title text-[var(--text-1)]"
              >
                This week
              </h2>
              <Button
                variant="ghost"
                onClick={onShowReview}
                className="-mr-3 rounded-full px-3 text-[length:var(--text-ui)]"
              >
                Week in Review
              </Button>
            </div>
            <WeekRings effort={dayEffort} today={todayIndex} />
            <p className="text-ui mt-4 text-[var(--text-3)]">
              {doneTasks.length + pomodorosThisWeek === 0
                ? "Each day fills in as you finish things."
                : `${count(doneTasks.length, "task")} finished, ${count(pomodorosThisWeek, "focus session")}.`}
              {plannedDays > 0 &&
                ` You planned ${plannedDays} of the last 7 days.`}
            </p>
          </section>
        </div>
      )}
      <TaskAddPanel
        isOpen={isTaskPanelOpen}
        onClose={() => {
          setIsTaskPanelOpen(false);
          setTimeout(() => setTaskToEdit(null), 300);
        }}
        onTaskAdded={refreshData}
        taskToEdit={taskToEdit}
      />
    </>
  );
}
