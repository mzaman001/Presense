"use client";

import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useCallback,
  useRef,
} from "react";
import { useUserId } from "@/components/providers/SessionProvider";
import { useAppStore } from "@/store/useAppStore";
import { useShallow } from "zustand/shallow"; // PERF-14: partial subscription
import { createClient, safeMutate } from "@/lib/supabase";
import type { Database } from "@/types/database.types";
import { toast } from "sonner";
import { X, ArrowRight, ChevronLeft, Sun, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Icon as UiIcon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/button";
import { Enso } from "@/components/ui/Enso";
import { useDialogFocus } from "@/hooks/useDialogFocus";
// INFRA-19: status writes on entity tables go through item-lifecycle.ts
import {
  activateItemWithDeadlinePatch,
  moveItemToTrashPatch,
  restoreItemPatch,
  revertItemPatch,
} from "@/lib/item-lifecycle";
import { flushOutbox } from "@/lib/capture-outbox";
import { endFirstRun, isFirstRun } from "@/lib/first-run";
import { offerReminders } from "@/lib/reminder-optin";
import { track } from "@/lib/track";
import {
  MindSweepPrompt,
  eveningSweepHints,
} from "@/components/features/MindSweep";
import { appendThreadEntry } from "@/lib/think-threads";
import { EveningReview } from "./ritual/EveningReview";
import { ShapeStep, SortStep } from "./ritual/MorningSteps";
import { RitualScene } from "./ritual/RitualScene";
import "./ritual/ritual.css";

/**
 * How high the sun stands at each morning step: half up over the hills, half
 * up over the tallest sheet, then clear of it.
 */
const MORNING_SUN = [0, 0.72, 1];

/** "Four things done. The rest will keep." */
function closingLine(done: number, left: number) {
  const words = "No,One,Two,Three,Four,Five,Six,Seven,Eight,Nine,Ten".split(
    ",",
  );
  const kept = left > 0 ? "The rest will keep." : "Nothing left hanging.";
  if (done === 0) return left > 0 ? "Today is done. The rest will keep." : kept;
  return `${words[done] ?? done} ${done === 1 ? "thing" : "things"} done. ${kept}`;
}

// ─── RitualOverlay ────────────────────────────────────────────────────────────
interface RitualOverlayProps {
  isOpen?: boolean;
  type?: "morning" | "evening" | null;
  onClose?: () => void;
  /** Closed already, and fading out. */
  leaving?: boolean;
}

export function RitualOverlay({
  isOpen,
  type,
  onClose,
  leaving = false,
}: RitualOverlayProps = {}) {
  const userId = useUserId();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const {
    activeRitual: storeActiveRitual,
    setActiveRitual: storeSetActiveRitual,
    userSettings,
    updateUserSetting,
    markMutation,
    setActiveTimer,
  } = useAppStore(
    useShallow((s) => ({
      activeRitual: s.activeRitual,
      setActiveRitual: s.setActiveRitual,
      userSettings: s.userSettings,
      updateUserSetting: s.updateUserSetting,
      markMutation: s.markMutation,
      setActiveTimer: s.setActiveTimer,
    })),
  );

  const activeRitual = type !== undefined ? type : storeActiveRitual;
  const isCurrentlyOpen =
    isOpen !== undefined ? isOpen : storeActiveRitual !== null;
  // Move focus into the ritual and keep it there while it's open.
  const dialogRef = useDialogFocus(isCurrentlyOpen && !leaving);

  const handleClose = useCallback(() => {
    // Stamp close time so AppInitializer holds off re-prompting (RITUAL_SNOOZE_MS)
    localStorage.setItem("presense_ritual_closed_at", String(Date.now()));
    // However the first plan ends (done, skipped or closed), it's over.
    if (isFirstRun()) endFirstRun();
    if (onClose) onClose();
    else storeSetActiveRitual(null);
  }, [onClose, storeSetActiveRitual]);

  // Morning: 0 = empty your head, 1 = sort loose ends, 2 = shape the day.
  const [step, setStep] = useState<0 | 1 | 2>(0);
  // Anything captured in the morning sweep; if so, sorting reloads first so
  // what just landed in Inbox is there to place.
  const [sweptCount, setSweptCount] = useState(0);
  // The first plan after onboarding: greet by name, ask for at least one
  // thing, and finish in the focus view on a task picked here.
  const [firstRun, setFirstRun] = useState(false);
  const [startTaskId, setStartTaskId] = useState<string | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [triageTasks, setTriageTasks] = useState<
    Database["public"]["Tables"]["items"]["Row"][]
  >([]);
  const [todayTasks, setTodayTasks] = useState<
    Database["public"]["Tables"]["items"]["Row"][]
  >([]);
  const [tomorrowTasks, setTomorrowTasks] = useState<
    Database["public"]["Tables"]["items"]["Row"][]
  >([]);
  const [completedTasks, setCompletedTasks] = useState<
    Database["public"]["Tables"]["items"]["Row"][]
  >([]);
  const [focusMinutes, setFocusMinutes] = useState(0);
  const [reflection, setReflection] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  // The evening is saved: the sun sets and night falls over the screen.
  const [dayClosed, setDayClosed] = useState(false);

  const capacity = userSettings?.daily_capacity_minutes ?? 240;
  // Today's real time, starting from the Settings default: a day with
  // appointments holds less. Only this morning's plan uses it.
  const [availableMinutes, setAvailableMinutes] = useState<number | null>(null);
  const dayMinutes = availableMinutes ?? capacity;

  const [todayString, setTodayString] = useState(() =>
    new Date().toLocaleDateString("en-CA"),
  );

  useEffect(() => {
    const update = () => {
      setTodayString((prev) => {
        const next = new Date().toLocaleDateString("en-CA");
        return prev === next ? prev : next;
      });
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") update();
    };
    const interval = setInterval(update, 60000);
    window.addEventListener("focus", update);
    window.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", update);
      window.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (!isCurrentlyOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const field =
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLInputElement
          ? e.target
          : null;
      if (e.key === "Escape") {
        // The first field has focus from the start, so Escape works there
        // too, unless something is written in it.
        if (e.defaultPrevented || field?.value) return;
        if (field?.type === "date") field.blur();
        else handleClose();
        return;
      }
      if (field || e.target instanceof HTMLButtonElement) return;
      if (activeRitual === "morning" && step === 1 && triageTasks.length > 0) {
        const firstTask = triageTasks[0];
        /* eslint-disable react-hooks/immutability */
        if (e.key === "Enter" || e.key === "1")
          handleTriageAction(firstTask.id, "today");
        if (e.key === "2") handleTriageAction(firstTask.id, "snooze");
        if (e.key === "3") handleTriageAction(firstTask.id, "backlog");
        /* eslint-enable react-hooks/immutability */
      }
      if (activeRitual === "morning" && step === 2 && e.key === "Backspace")
        setStep(1);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCurrentlyOpen, activeRitual, step, triageTasks, handleClose]);

  useEffect(() => {
    if (isCurrentlyOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isCurrentlyOpen]);

  const loadData = useCallback(
    async ({ quiet = false }: { quiet?: boolean } = {}) => {
      if (!quiet) setLoading(true);
      try {
        if (activeRitual === "morning") {
          // INFRA-18: explicit user_id filter for planner index usage.
          const { data: tasks } = await supabase
            .from("items")
            .select("*")
            .eq("user_id", userId)
            .in("status", ["inbox", "active", "overdue"]);
          if (tasks) {
            const todayStart = new Date().setHours(0, 0, 0, 0);
            /* @todo: Untyped usage justified per TOOL-01 */

            setTriageTasks(
              tasks.filter(
                (t) =>
                  t.status === "inbox" ||
                  t.status === "overdue" ||
                  (t.status === "active" &&
                    t.deadline &&
                    new Date(t.deadline).getTime() < todayStart),
              ),
            );
            /* @todo: Untyped usage justified per TOOL-01 */

            setTodayTasks(
              tasks.filter(
                (t) =>
                  t.status === "active" &&
                  t.deadline &&
                  new Date(t.deadline).getTime() >= todayStart &&
                  new Date(t.deadline).getTime() < todayStart + 86400000,
              ),
            );
          }
        } else {
          const todayStart = new Date().setHours(0, 0, 0, 0);
          const startISO = new Date(todayStart).toISOString();
          // INFRA-18: explicit user_id filter for planner index usage.
          const [{ data: completed }, { data: incomplete }, { data: logs }] =
            await Promise.all([
              supabase
                .from("items")
                .select("*")
                .eq("user_id", userId)
                .eq("status", "done")
                .gte("completed_at", startISO),
              supabase
                .from("items")
                .select("*")
                .eq("user_id", userId)
                .eq("status", "active"),
              supabase
                .from("session_logs")
                .select("*")
                .eq("user_id", userId)
                .eq("type", "work")
                .gte("completed_at", startISO),
            ]);
          setCompletedTasks(completed || []);
          /* @todo: Untyped usage justified per TOOL-01 */

          setTriageTasks(
            (incomplete || []).filter(
              (t) =>
                t.deadline &&
                new Date(t.deadline).getTime() < todayStart + 86400000,
            ),
          );
          /* @todo: Untyped usage justified per TOOL-01 */

          setTomorrowTasks(
            (incomplete || []).filter(
              (t) =>
                t.deadline &&
                new Date(t.deadline).getTime() >= todayStart + 86400000 &&
                new Date(t.deadline).getTime() < todayStart + 86400000 * 2,
            ),
          );
          /* @todo: Untyped usage justified per TOOL-01 */

          setFocusMinutes(
            (logs || []).reduce(
              (s: number, l) => s + (l.duration_minutes || 0),
              0,
            ),
          );
          setReflection("");
        }
      } catch {
        toast.error("Couldn't load your ritual. Please try again.");
      } finally {
        setLoading(false);
      }
    },
    [activeRitual, supabase, userId],
  );

  useEffect(() => {
    if (!activeRitual) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStep(0);
    setSweptCount(0);
    setAvailableMinutes(null);
    setFirstRun(activeRitual === "morning" && isFirstRun());
    setStartTaskId(null);
    void loadData();
  }, [activeRitual, loadData, todayString]);

  /** Morning: leave the sweep for sorting, with anything just captured. */
  const continueFromSweep = async () => {
    if (sweptCount > 0) {
      setAdvancing(true);
      // Wait for the captures to reach the database so they're listed.
      await flushOutbox(supabase, userId).catch(() => undefined);
      await loadData({ quiet: true });
      setAdvancing(false);
    }
    setStep(1);
  };

  const handleTriageAction = async (
    taskId: string,
    action: "today" | "backlog" | "snooze",
  ) => {
    const task = triageTasks.find((t) => t.id === taskId);
    if (!task) return;

    setTriageTasks((prev) => prev.filter((t) => t.id !== taskId));
    const now = new Date();
    // INFRA-19: status transition through item-lifecycle; the deadline math
    // stays here (scheduling, not lifecycle state).
    const payload =
      action === "today"
        ? activateItemWithDeadlinePatch(now.toISOString())
        : action === "snooze"
          ? activateItemWithDeadlinePatch(
              new Date(now.getTime() + 86400000).toISOString(),
            )
          : activateItemWithDeadlinePatch(null);

    if (action === "today")
      setTodayTasks((prev) => [...prev, { ...task, ...payload }]);

    try {
      const { error } = await supabase
        .from("items")
        .update(payload)
        .eq("id", taskId);
      if (error) throw error;
      markMutation("items");

      const actionLabels = {
        today: "Added to today",
        backlog: "Saved for someday",
        snooze: "Moved to tomorrow",
      };
      toast.success(actionLabels[action], {
        action: {
          label: "Undo",
          onClick: async () => {
            if (action === "today")
              setTodayTasks((prev) => prev.filter((t) => t.id !== taskId));
            setTriageTasks((prev) => [task, ...prev]);
            // BUG-38: check error before claiming the undo succeeded
            const { success } = await safeMutate(
              () =>
                supabase
                  .from("items")
                  .update(revertItemPatch(task.status, task.deadline))
                  .eq("id", taskId),
              "Failed to undo",
            );
            if (!success) {
              if (action === "today")
                setTodayTasks((prev) => [...prev, { ...task, ...payload }]);
              setTriageTasks((prev) => prev.filter((t) => t.id !== taskId));
              return;
            }
            markMutation("items");
          },
        },
      });
    } catch {
      toast.error("Failed to update task");
    }
  };

  /** Shape step: take a task out of today when the day is too full. */
  const handleMoveToTomorrow = async (taskId: string) => {
    const task = todayTasks.find((t) => t.id === taskId);
    if (!task) return;
    // Tomorrow's date, keeping the task's time of day.
    const now = new Date();
    const tomorrow = task.deadline ? new Date(task.deadline) : new Date(now);
    tomorrow.setFullYear(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    if (!task.deadline) tomorrow.setHours(23, 59, 0, 0);
    setTodayTasks((prev) => prev.filter((t) => t.id !== taskId));
    const { success } = await safeMutate(
      () =>
        supabase
          .from("items")
          .update({ deadline: tomorrow.toISOString() })
          .eq("id", taskId),
      "Couldn't move the task",
    );
    if (!success) {
      setTodayTasks((prev) => [...prev, task]);
      return;
    }
    markMutation("items");
    toast.success("Moved to tomorrow", {
      action: {
        label: "Undo",
        onClick: async () => {
          const { success: undone } = await safeMutate(
            () =>
              supabase
                .from("items")
                .update({ deadline: task.deadline })
                .eq("id", taskId),
            "Failed to undo",
          );
          if (!undone) return;
          markMutation("items");
          setTodayTasks((prev) => [...prev, task]);
        },
      },
    });
  };

  const handleEstimateChange = async (taskId: string, minutes: number) => {
    const val = Math.max(0, minutes);
    const previousEstimate =
      todayTasks.find((t) => t.id === taskId)?.time_estimate ?? null;
    setTodayTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, time_estimate: val } : t)),
    );
    // BUG-38: safeMutate checks the DB error (try/catch alone does not)
    const { success } = await safeMutate(
      () =>
        supabase.from("items").update({ time_estimate: val }).eq("id", taskId),
      "Failed to update estimate",
    );
    if (!success) {
      setTodayTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, time_estimate: previousEstimate } : t,
        ),
      );
      return;
    }
    markMutation("items");
  };

  // First run: the task "Start my day" opens the focus view on. The one
  // tapped in "Shape your day", else the first planned for today.
  const startTask = firstRun
    ? (todayTasks.find((t) => t.id === startTaskId) ?? todayTasks[0])
    : undefined;

  const handleFinishMorning = async () => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from("user_settings")
        .update({
          last_ritual_date: todayString,
        })
        .eq("user_id", userId);
      if (error) throw error;

      const { error: logError } = await supabase
        .from("ritual_logs")
        .insert({ user_id: userId, ritual_type: "morning" });
      if (logError) console.error("Failed to log morning ritual:", logError);

      updateUserSetting("last_ritual_date", todayString);
      if (firstRun) track("first_plan_finished");
      // The moment a reminder is worth having: just planned a day.
      setTimeout(() => offerReminders(userSettings?.nudge_time), 1200);
      toast.success("Morning planning done — have a focused day!", {
        icon: (
          <UiIcon className="h-4 w-4 text-[var(--accent-text)]" icon={Sun} />
        ),
      });
      handleClose();
      router.push("/");
      // Opens ready: nothing counts down until they press Start.
      if (startTask) {
        setActiveTimer({
          taskId: startTask.id,
          taskTitle: startTask.title,
          firstStep: startTask.first_step,
        });
      }
    } catch (err: unknown) {
      toast.error("Failed to save", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setSaving(false);
    }
  };

  /**
   * Evening leftovers: carry to tomorrow or to a chosen day, keeping the
   * task's time of day. A neutral decision, never an "overdue" pile.
   */
  const handleCarryOver = async (taskId: string, day?: string) => {
    const task = triageTasks.find((t) => t.id === taskId);
    let target: Date;
    if (day) {
      const [y, mo, d] = day.split("-").map(Number);
      target = task?.deadline ? new Date(task.deadline) : new Date();
      target.setFullYear(y, mo - 1, d);
      if (!task?.deadline) target.setHours(23, 59, 0, 0);
    } else {
      target = new Date();
      target.setDate(target.getDate() + 1);
    }
    setTriageTasks((prev) => prev.filter((t) => t.id !== taskId));

    try {
      const { error } = await supabase
        .from("items")
        .update({ deadline: target.toISOString() })
        .eq("id", taskId);
      if (error) throw error;
      markMutation("items");

      const label = day
        ? `Moved to ${target.toLocaleDateString(undefined, {
            weekday: "short",
            month: "short",
            day: "numeric",
          })}`
        : "Carried over to tomorrow";
      toast.success(label, {
        action: {
          label: "Undo",
          onClick: async () => {
            if (task) {
              setTriageTasks((prev) => [task, ...prev]);
              // BUG-38: check error before claiming the undo succeeded
              const { success } = await safeMutate(
                () =>
                  supabase
                    .from("items")
                    .update({ deadline: task.deadline })
                    .eq("id", taskId),
                "Failed to undo",
              );
              if (!success) {
                setTriageTasks((prev) => prev.filter((t) => t.id !== taskId));
                return;
              }
              markMutation("items");
            }
          },
        },
      });
    } catch {
      toast.error("Failed to carry over");
    }
  };

  /** "Let it go": to Trash, with Undo. Dropping is a valid decision. */
  const handleDrop = async (taskId: string) => {
    const task = triageTasks.find((t) => t.id === taskId);
    if (!task) return;
    setTriageTasks((prev) => prev.filter((t) => t.id !== taskId));
    const { success } = await safeMutate(
      () =>
        supabase.from("items").update(moveItemToTrashPatch()).eq("id", taskId),
      "Couldn't drop the task",
    );
    if (!success) {
      setTriageTasks((prev) => [task, ...prev]);
      return;
    }
    markMutation("items");
    toast.success("Let go", {
      description: "It's in Trash if you change your mind.",
      action: {
        label: "Undo",
        onClick: async () => {
          const { success: restored } = await safeMutate(
            () =>
              supabase
                .from("items")
                .update(restoreItemPatch("active"))
                .eq("id", taskId),
            "Failed to undo",
          );
          if (!restored) return;
          markMutation("items");
          setTriageTasks((prev) => [task, ...prev]);
        },
      },
    });
  };

  const handleFinishEvening = async () => {
    setSaving(true);
    try {
      if (reflection.trim()) {
        const dateStr = new Date().toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
        const title = `Daily Note: ${dateStr}`;
        const { data: existing } = await supabase
          .from("threads")
          .select("*")
          .eq("title", title)
          .eq("user_id", userId)
          .eq("status", "active")
          .limit(1);
        /* @todo: Untyped usage justified per TOOL-01 */

        let threadId = "";
        if (existing && existing.length > 0) {
          threadId = existing[0].id;
        } else {
          const { data: ins, error: insError } = await supabase
            .from("threads")
            .insert({
              user_id: userId,
              title,
              color_accent: "#E5B41E",
              is_pinned: true,
              entries: [],
            })
            .select("*")
            .single();
          if (insError) throw insError;
          if (ins) {
            threadId = ins.id;
          }
        }
        if (threadId) {
          // Appended on the server, so a note added elsewhere today isn't
          // overwritten by this copy of the list.
          await appendThreadEntry(supabase, threadId, {
            text: reflection.trim(),
            created_at: new Date().toISOString(),
          });
          markMutation("threads");
        }
      }

      const { error } = await supabase
        .from("user_settings")
        .update({
          last_evening_ritual_date: todayString,
        })
        .eq("user_id", userId);
      if (error) throw error;

      const { error: logError } = await supabase
        .from("ritual_logs")
        .insert({ user_id: userId, ritual_type: "evening" });
      if (logError) console.error("Failed to log evening ritual:", logError);

      updateUserSetting("last_evening_ritual_date", todayString);
      setDayClosed(true);
    } catch (err: unknown) {
      toast.error("Failed to complete evening ritual", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    if (userId) {
      // BUG-38: check error before claiming the skip succeeded
      if (activeRitual === "morning") {
        const { success } = await safeMutate(
          () =>
            supabase
              .from("user_settings")
              .update({ last_ritual_date: todayString })
              .eq("user_id", userId),
          "Failed to skip ritual",
        );
        if (!success) return;
        updateUserSetting("last_ritual_date", todayString);
      } else {
        const { success } = await safeMutate(
          () =>
            supabase
              .from("user_settings")
              .update({ last_evening_ritual_date: todayString })
              .eq("user_id", userId),
          "Failed to skip ritual",
        );
        if (!success) return;
        updateUserSetting("last_evening_ritual_date", todayString);
      }
    }
    toast.success(
      "Ritual skipped for today. You can always open it from the sidebar.",
    );
    handleClose();
  };

  const isMorning = activeRitual === "morning";
  // Local noon of today, so the hints rotate on the viewer's own date.
  const eveningHints = eveningSweepHints(new Date(`${todayString}T12:00`));

  // The sheet is as tall as its step. When that changes it slides to its new
  // height instead of jumping: a transform only, nothing is laid out again.
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheetHeight = useRef(0);
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const from = sheetHeight.current;
    const to = sheet.offsetHeight;
    sheetHeight.current = to;
    const calm =
      document.documentElement.classList.contains("reduce-motion") ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!from || from === to || calm) return;
    sheet.animate?.(
      [{ transform: `translateY(${to - from}px)` }, { transform: "none" }],
      { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [step, loading]);

  // iOS and Android lay the keyboard over the page instead of shrinking it:
  // lift the sheet by however much it covers.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const lift = () => {
      const covered =
        window.innerHeight - viewport.height - Math.max(0, viewport.offsetTop);
      sheetRef.current?.style.setProperty(
        "--keyboard",
        `${covered > 80 ? Math.round(covered) : 0}px`,
      );
    };
    viewport.addEventListener("resize", lift);
    return () => viewport.removeEventListener("resize", lift);
  }, []);

  // Closing the day removes the button that was pressed: move focus on.
  const goodNightRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (dayClosed) goodNightRef.current?.focus({ preventScroll: true });
  }, [dayClosed]);

  if (!isCurrentlyOpen || !activeRitual) return null;

  const hour = new Date().getHours();
  const firstName = (userSettings?.display_name ?? "").trim().split(/\s+/)[0];
  const greet = (text: string) =>
    firstName ? `${text}, ${firstName}.` : `${text}.`;
  const heading = isMorning
    ? step === 0
      ? greet(hour < 12 ? "Good morning" : "Let's plan the day")
      : step === 1
        ? "Sort the loose ends."
        : "Shape your day."
    : dayClosed
      ? "Rest well."
      : "Let the day go.";
  const guidance = isMorning
    ? step === 0
      ? "First, empty your head. Anything at all, one at a time."
      : step === 1
        ? "Give each one a place."
        : firstRun
          ? "This is what you've chosen for today. Tap the one to start with."
          : "This is what you've chosen for today. Estimates keep it honest."
    : "Close the open loops, empty your head, and rest.";
  const spinner = (
    <Loader2 aria-hidden="true" className="size-4 animate-spin" />
  );

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ritual-title"
      data-testid="ritual-overlay"
      data-leaving={leaving || undefined}
      inert={leaving}
      // The evening is dark in both modes, like the sky it closes under.
      className={isMorning ? "ritual" : "ritual sunset"}
    >
      <RitualScene
        sky={isMorning ? "morning" : "evening"}
        sun={isMorning ? MORNING_SUN[step] : dayClosed ? 0 : 1}
      />
      {dayClosed && <RitualScene sky="night" sun={1} />}

      <button
        type="button"
        onClick={handleClose}
        aria-label="Close"
        className="ritual-close"
      >
        <X aria-hidden="true" className="size-5" />
      </button>

      <div className="ritual-head" data-closed={dayClosed || undefined}>
        {dayClosed ? (
          <Enso size={170} draw className="ritual-enso" />
        ) : (
          <p className="ritual-kind">
            <span className={isMorning ? "sr-only" : undefined}>
              {isMorning ? "Morning planning" : "Evening review"}
            </span>
            {isMorning && (
              <>
                <span className="sr-only">, step {step + 1} of 3</span>
                <span aria-hidden="true" className="ritual-dots">
                  {[0, 1, 2].map((s) => (
                    <i key={s} data-on={s <= step || undefined} />
                  ))}
                </span>
              </>
            )}
          </p>
        )}
        {/* The evening starts with reading, so focus starts on its name; the
            morning's first field takes focus itself. */}
        <h2
          id="ritual-title"
          key={heading}
          tabIndex={-1}
          data-autofocus={isMorning ? undefined : true}
        >
          {heading}
        </h2>
        {dayClosed && (
          <>
            <p className="ritual-closing">
              {closingLine(
                completedTasks.length,
                triageTasks.length + tomorrowTasks.length,
              )}
            </p>
            <Button
              ref={goodNightRef}
              size="panel"
              onClick={handleClose}
              className="ritual-good-night"
            >
              Good night
            </Button>
          </>
        )}
      </div>

      <div
        ref={sheetRef}
        className="ritual-sheet"
        data-gone={dayClosed || undefined}
        inert={dayClosed}
      >
        {/* A new one per step, so each starts at its top. */}
        <div key={step} className="ritual-body">
          {loading ? (
            <div className="ritual-loading" role="status">
              <Enso size={36} spin />
              <p>Preparing your ritual…</p>
            </div>
          ) : (
            <div className="ritual-step">
              <p className="ritual-guide">{guidance}</p>
              {!isMorning ? (
                <EveningReview
                  done={completedTasks}
                  focusMinutes={focusMinutes}
                  open={triageTasks}
                  tomorrow={tomorrowTasks}
                  hints={eveningHints}
                  reflection={reflection}
                  onReflection={setReflection}
                  onCarry={(id, day) => void handleCarryOver(id, day)}
                  onDrop={(id) => void handleDrop(id)}
                />
              ) : step === 0 ? (
                <>
                  <MindSweepPrompt
                    prompt="What's on your mind?"
                    hideLabel
                    placeholder="What's on your mind?"
                    autoFocus
                    onCaptured={() => setSweptCount((n) => n + 1)}
                  />
                  <p className="ritual-note">
                    {firstRun
                      ? "Tasks, errands, ideas, worries. Press Enter after each one and it's sorted for you. Add at least one to continue."
                      : "Press Enter after each one and it's sorted for you. Continue whenever your head feels clear."}
                  </p>
                </>
              ) : step === 1 ? (
                <SortStep
                  tasks={triageTasks}
                  onAction={(id, action) => void handleTriageAction(id, action)}
                />
              ) : (
                <ShapeStep
                  tasks={todayTasks}
                  capacity={dayMinutes}
                  onCapacity={setAvailableMinutes}
                  onEstimate={(id, min) => void handleEstimateChange(id, min)}
                  onTomorrow={(id) => void handleMoveToTomorrow(id)}
                  firstUp={startTask?.id}
                  onFirstUp={firstRun ? setStartTaskId : undefined}
                />
              )}
            </div>
          )}
        </div>

        <div className="ritual-foot">
          {isMorning && step > 0 ? (
            <Button
              variant="ghost"
              size="panel"
              onClick={() => setStep(step === 2 ? 1 : 0)}
            >
              <ChevronLeft aria-hidden="true" className="size-4" /> Back
            </Button>
          ) : (
            <Button variant="ghost" size="panel" onClick={handleSkip}>
              Skip for today
            </Button>
          )}
          {!isMorning ? (
            <Button
              size="panel"
              disabled={saving}
              onClick={handleFinishEvening}
            >
              {saving ? spinner : "Close the day"}
            </Button>
          ) : step === 2 ? (
            <Button
              size="panel"
              disabled={saving}
              onClick={handleFinishMorning}
            >
              {saving ? spinner : "Start my day"}
            </Button>
          ) : (
            // Sorting is never required: anything left unplaced simply stays
            // where it is.
            <Button
              size="panel"
              disabled={
                step === 0 && (advancing || (firstRun && sweptCount === 0))
              }
              onClick={() =>
                step === 0 ? void continueFromSweep() : setStep(2)
              }
            >
              {advancing ? (
                spinner
              ) : (
                <>
                  Continue
                  <ArrowRight aria-hidden="true" className="size-4" />
                </>
              )}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export default RitualOverlay;
