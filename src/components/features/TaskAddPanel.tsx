"use client";
import { Input } from "../ui/Input";
import {
  insertNewTaskIntoCaches,
  readSubtasks,
  updateTaskInCaches,
  type TaskRecord,
} from "@/lib/task-cache";
import { useUserId } from "@/components/providers/SessionProvider";
import { logger } from "@/lib/logger";
import React, { useState, useEffect, useRef } from "react";
import TextareaAutosize from "react-textarea-autosize";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { taskSchema } from "@/lib/schemas";
import { parseTaskText } from "@/lib/nlp/parse-task-text";
import { z } from "zod";
import {
  X,
  ArrowRight,
  CalendarDays,
  Clock,
  Flag,
  Loader2,
  Repeat,
  Timer,
  Trash2,
  Plus,
} from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { Popover } from "@/components/ui/Popover";
import { toast } from "sonner";
import { createClient, safeMutate } from "@/lib/supabase";
import type { Database } from "@/types/database.types";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

/**
 * Panel repeat controls for an RRULE. INTERVAL is checked first: it used to
 * come after the WEEKLY check, so "every other week" reopened as plain
 * Weekly and lost its interval on save.
 */
function rruleToRepeatState(rrule: string | null) {
  const state = {
    freq: "Does not repeat",
    days: [] as string[],
    customRRule: "",
    customInterval: 1,
    customFreq: "WEEKLY",
  };
  if (!rrule) return state;
  if (rrule.includes("INTERVAL=")) {
    state.freq = "Custom";
    state.customRRule = rrule;
    const interval = rrule.match(/INTERVAL=(\d+)/);
    if (interval) state.customInterval = parseInt(interval[1]);
    const f = rrule.match(/FREQ=([A-Z]+)/);
    if (f) state.customFreq = f[1];
  } else if (rrule === "FREQ=DAILY") state.freq = "Daily";
  else if (rrule === "FREQ=MONTHLY") state.freq = "Monthly";
  else if (/^FREQ=WEEKLY(;BYDAY=[A-Z,]+)?$/.test(rrule)) {
    state.freq = "Weekly";
    const byDay = rrule.match(/BYDAY=([A-Z,]+)/);
    if (byDay) state.days = byDay[1].split(",");
  } else {
    state.freq = "Custom";
    state.customRRule = rrule;
    const f = rrule.match(/FREQ=([A-Z]+)/);
    if (f) state.customFreq = f[1];
  }
  return state;
}
import {
  categoryInk,
  DEFAULT_DO_CATEGORIES,
  PRIORITIES,
} from "@/lib/constants";
import { useQueryClient } from "@tanstack/react-query";
import { useAppStore } from "@/store/useAppStore";
import { cn, formatRRule } from "@/lib/utils";
import { formatMinutes } from "@/lib/format-minutes";
import { format } from "date-fns";
import { Sheet } from "@/components/ui/Sheet";
// INFRA-19: status writes on entity tables go through item-lifecycle.ts
import { moveItemToTrashPatch, newTaskInsert } from "@/lib/item-lifecycle";
import { Button } from "@/components/ui/button";
import { Enso } from "@/components/ui/Enso";
import { RemindMeRow } from "@/components/features/RemindMeRow";
import { upcomingReminder } from "@/lib/reminder-times";
import { useUnsavedGuard } from "@/hooks/useUnsavedGuard";
import { enqueueRows, flushOutbox } from "@/lib/capture-outbox";
import { friendlyError } from "@/lib/friendly-error";

/**
 * The panel edits an `items` row. Callers pass the row straight through, so
 * this is the generated shape with the columns the form does not touch made
 * optional (creation flows build a partial).
 */
type TaskEditData = Partial<TaskRecord> & { id: string; title: string };

/**
 * The stored rows carry only { text, completed }; the form needs a stable
 * client-side id for list keys and reordering.
 */
function withSubtaskIds(
  subtasks: { text: string; completed: boolean }[],
): { id: string; text: string; completed: boolean }[] {
  return subtasks.map((subtask, index) => ({
    id: `${index}-${subtask.text}`,
    ...subtask,
  }));
}

const ESTIMATES = [
  { minutes: 15, label: "15 min" },
  { minutes: 30, label: "30 min" },
  { minutes: 60, label: "1 h" },
  { minutes: 120, label: "2 h" },
];

/** "No particular time" is kept as the end (or the very start) of the day. */
const hasClockTime = (d: Date) => {
  const minutes = d.getHours() * 60 + d.getMinutes();
  return minutes !== 0 && minutes !== 23 * 60 + 59;
};

type QuickDay = "today" | "tomorrow" | "weekend" | "next_week";

/** The day a quick choice means, at the end of it. */
function quickDay(type: QuickDay) {
  const d = new Date();
  if (type === "tomorrow") d.setDate(d.getDate() + 1);
  else if (type === "weekend")
    d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  else if (type === "next_week")
    d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  d.setHours(23, 59, 0, 0);
  return d;
}

/** Today, tomorrow, and the next day worth offering: Saturday, or Monday
    once Saturday is one of the first two. */
function quickDays() {
  const weekday = new Date().getDay();
  return [
    { id: "today" as const, label: "Today" },
    { id: "tomorrow" as const, label: "Tomorrow" },
    weekday >= 5
      ? { id: "next_week" as const, label: "Monday" }
      : { id: "weekend" as const, label: "Saturday" },
  ];
}

type TaskFormValues = z.infer<typeof taskSchema>;

// BUG-42: plain-state fields not tracked by RHF's isDirty. Snapshot at open,
// compare at close, so close/beforeunload guards don't miss edits to them.
interface ManualSnapshot {
  subtasks: { id: string; text: string; completed: boolean }[];
  timeEstimate: number | null;
  freq: string;
  days: string[];
  customRRule: string;
  customInterval: number;
  customFreq: string;
  startDate: string;
  remindAt: string;
}

interface TaskAddPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onTaskAdded?: () => void;
  taskToEdit?: TaskEditData | null;
  initialDeadline?: Date | null;
}

export function TaskAddPanel({
  isOpen,
  onClose,
  onTaskAdded,
  taskToEdit,
  initialDeadline,
}: TaskAddPanelProps) {
  const userId = useUserId();
  const queryClient = useQueryClient();
  const [parsedDeadline, setParsedDeadline] = useState<Date | null>(null);
  const [startDate, setStartDate] = useState("");
  const [parsedStartDate, setParsedStartDate] = useState<Date | null>(null);
  // "Remind me": a datetime-local value, or "" for no reminder.
  const [remindAt, setRemindAt] = useState("");
  const [isManualDate, setIsManualDate] = useState(false);
  const [timeEstimate, setTimeEstimate] = useState<number | null>(null);
  const [subtasks, setSubtasks] = useState<
    { id: string; text: string; completed: boolean }[]
  >([]);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting, isValid, isDirty },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskSchema),
    defaultValues: {
      title: "",
      category: "work",
      priority: null,
      deadline: "",
      notes: "",
      first_step: "",
    },
    mode: "onChange",
  });

  // Re-render on every keystroke in these fields: the unsaved-changes check
  // (`dirty`, below) is computed during render and goes stale without it.
  watch("title");
  watch("notes");
  watch("first_step");
  const deadlineValue = watch("deadline");
  const categoryValue = watch("category");
  const priorityValue = watch("priority");

  const [freq, setFreq] = useState("Does not repeat");
  const [days, setDays] = useState<string[]>([]);
  const [customRRule, setCustomRRule] = useState("");
  const [customInterval, setCustomInterval] = useState(1);
  const [customFreq, setCustomFreq] = useState("WEEKLY");
  // Once the user touches the repeat controls, typing stops overriding them.
  const [isManualRepeat, setIsManualRepeat] = useState(false);
  const applyRepeat = (rrule: string | null) => {
    const next = rruleToRepeatState(rrule);
    setFreq(next.freq);
    setDays(next.days);
    setCustomRRule(next.customRRule);
    setCustomInterval(next.customInterval);
    setCustomFreq(next.customFreq);
  };

  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [categoriesList, setCategoriesList] = useState<string[]>([]);

  const [deleteTaskConfirm, setDeleteTaskConfirm] = useState(false);
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false);
  const manualBaselineRef = useRef<ManualSnapshot | null>(null);
  // What the title text last set for priority, estimate and category
  // ("p1", "30m", "#health"), and the category to return to without a tag.
  const parsedDetailsRef = useRef<{
    priority: number | null;
    estimate: number | null;
    category: string | null;
    categoryFallback: string;
  }>({
    priority: null,
    estimate: null,
    category: null,
    categoryFallback: "work",
  });

  const manualSnapshot = (): ManualSnapshot => ({
    subtasks,
    timeEstimate,
    freq,
    days,
    customRRule,
    customInterval,
    customFreq,
    startDate,
    remindAt,
  });

  const manualDirty = () =>
    manualBaselineRef.current !== null &&
    JSON.stringify(manualSnapshot()) !==
      JSON.stringify(manualBaselineRef.current);

  const dirty = isDirty || manualDirty();
  useUnsavedGuard(dirty);

  const handleClose = () => {
    if (dirty) {
      setShowUnsavedWarning(true);
    } else {
      onClose();
    }
  };

  const userSettings = useAppStore((s) => s.userSettings); // PERF-14

  useEffect(() => {
    if (isOpen) {
      setCategoriesList(userSettings?.do_categories || DEFAULT_DO_CATEGORIES);
    }
  }, [isOpen, userSettings?.do_categories]);

  const handleAddCategory = async () => {
    if (!newCategoryName.trim()) {
      setIsAddingCategory(false);
      return;
    }
    const name = newCategoryName.trim().toLowerCase();
    if (!categoriesList.includes(name)) {
      const newList = [...categoriesList, name];
      setCategoriesList(newList);
      setValue("category", name, { shouldValidate: true, shouldDirty: true });

      const supabase = createClient();
      if (userId) {
        // BUG-38: check error before committing the new category to state
        const { success } = await safeMutate(
          () =>
            supabase
              .from("user_settings")
              .update({ do_categories: newList })
              .eq("user_id", userId),
          "Failed to save category",
        );
        if (!success) {
          setCategoriesList(categoriesList);
          return;
        }
        const updatedSettings = { ...userSettings, do_categories: newList };
        useAppStore.getState().setUserSettings(updatedSettings);
      }
    } else {
      setValue("category", name, { shouldValidate: true, shouldDirty: true });
    }
    setNewCategoryName("");
    setIsAddingCategory(false);
  };

  const confirmDelete = async () => {
    if (!taskToEdit) return;

    // Save current caches for possible rollback
    const previousTasks = queryClient.getQueryData<TaskEditData[]>(["tasks"]);
    const previousDashboard = queryClient.getQueryData<{
      tasks: TaskEditData[];
    }>(["dashboard"]);

    // Optimistically remove from ["tasks"]
    queryClient.setQueryData<TaskEditData[]>(
      ["tasks"],
      (old) => old?.filter((t) => t.id !== taskToEdit.id) ?? [],
    );

    // Optimistically remove from ["dashboard"]
    queryClient.setQueryData<{ tasks: TaskEditData[] }>(
      ["dashboard"],
      (old) => {
        if (!old) return old;
        return {
          ...old,
          tasks: old.tasks?.filter((t) => t.id !== taskToEdit.id) ?? [],
        };
      },
    );

    try {
      useAppStore.getState().markMutation();
      const supabase = createClient();
      const { error } = await supabase
        .from("items")
        .update(moveItemToTrashPatch())
        .eq("id", taskToEdit.id);
      if (error) throw error;

      toast.success("Task moved to trash");
      if (onTaskAdded) onTaskAdded();
      onClose();
    } catch (err: unknown) {
      // Rollback on failure
      queryClient.setQueryData(["tasks"], previousTasks);
      queryClient.setQueryData(["dashboard"], previousDashboard);

      toast.error("Couldn't move it to the trash", {
        description: friendlyError(err),
      });
    } finally {
      setDeleteTaskConfirm(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      parsedDetailsRef.current = {
        priority: null,
        estimate: null,
        category: null,
        categoryFallback: taskToEdit?.category || "work",
      };
      if (taskToEdit) {
        reset({
          title: taskToEdit.title || "",
          category: taskToEdit.category || "work",
          priority: taskToEdit.priority || null,
          notes: taskToEdit.notes || "",
          first_step: taskToEdit.first_step || "",
          deadline: taskToEdit.deadline
            ? format(new Date(taskToEdit.deadline), "yyyy-MM-dd'T'HH:mm")
            : "",
        });
        setIsManualDate(false);
        setTimeEstimate(taskToEdit.time_estimate || null);
        setSubtasks(withSubtaskIds(readSubtasks(taskToEdit.subtasks)));

        applyRepeat(taskToEdit.recurrence ?? null);
        // Editing the title of an existing task must not rewrite its repeat.
        setIsManualRepeat(true);

        if (taskToEdit.deadline) {
          const d = new Date(taskToEdit.deadline);
          setParsedDeadline(d);
        } else {
          setParsedDeadline(null);
        }

        let nextStartDate = "";
        if (taskToEdit.start_date) {
          const d = new Date(taskToEdit.start_date);
          setParsedStartDate(d);
          nextStartDate = format(d, "yyyy-MM-dd'T'HH:mm");
          setStartDate(nextStartDate);
        } else {
          setParsedStartDate(null);
          setStartDate("");
        }

        // Only a reminder still to come; a sent or past one is cleared on save.
        const pendingReminder = upcomingReminder(taskToEdit);
        const nextRemindAt = pendingReminder
          ? format(pendingReminder, "yyyy-MM-dd'T'HH:mm")
          : "";
        setRemindAt(nextRemindAt);

        manualBaselineRef.current = {
          subtasks: withSubtaskIds(readSubtasks(taskToEdit.subtasks)),
          timeEstimate: taskToEdit.time_estimate || null,
          ...rruleToRepeatState(taskToEdit.recurrence ?? null),
          startDate: nextStartDate,
          remindAt: nextRemindAt,
        };
      } else {
        reset({
          title: "",
          category: "work",
          priority: null,
          notes: "",
          first_step: "",
          deadline: initialDeadline
            ? format(initialDeadline, "yyyy-MM-dd'T'HH:mm")
            : "",
        });
        setParsedDeadline(initialDeadline ?? null);
        setStartDate("");
        setParsedStartDate(null);
        setRemindAt("");
        applyRepeat(null);
        setIsManualRepeat(false);
        setIsManualDate(false);
        setTimeEstimate(null);
        setSubtasks([]);
        manualBaselineRef.current = {
          subtasks: [],
          timeEstimate: null,
          freq: "Does not repeat",
          days: [],
          customRRule: "",
          customInterval: 1,
          customFreq: "WEEKLY",
          startDate: "",
          remindAt: "",
        };
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, taskToEdit, initialDeadline]);

  const handleTitleChange = async (val: string) => {
    const parsed = await parseTaskText(val, { categories: categoriesList });
    // Priority, estimate and category follow the text only while they still
    // hold what the text last set, so a value picked by hand is never
    // overwritten.
    const last = parsedDetailsRef.current;
    if (categoryValue === (last.category ?? last.categoryFallback)) {
      setValue("category", parsed.category ?? last.categoryFallback, {
        shouldDirty: true,
      });
    }
    if (priorityValue === parsedDetailsRef.current.priority) {
      setValue("priority", parsed.priority, { shouldDirty: true });
    }
    if (timeEstimate === parsedDetailsRef.current.estimate) {
      setTimeEstimate(parsed.estimateMinutes);
    }
    parsedDetailsRef.current = {
      ...last,
      priority: parsed.priority,
      estimate: parsed.estimateMinutes,
      category: parsed.category,
    };
    if (!isManualDate) {
      if (parsed.deadline) {
        setParsedDeadline(parsed.deadline);
        setValue("deadline", format(parsed.deadline, "yyyy-MM-dd'T'HH:mm"), {
          shouldValidate: true,
          shouldDirty: true,
        });
      } else {
        setParsedDeadline(null);
        setValue("deadline", "", { shouldValidate: true, shouldDirty: true });
      }
    }
    if (!isManualRepeat) applyRepeat(parsed.recurrence);
  };

  const handleManualDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setIsManualDate(true);
    if (e.target.value) {
      setParsedDeadline(new Date(e.target.value));
      setValue("deadline", e.target.value, {
        shouldValidate: true,
        shouldDirty: true,
      });
    } else {
      setParsedDeadline(null);
      setValue("deadline", "", { shouldValidate: true, shouldDirty: true });
    }
  };

  const setDeadline = (d: Date | null) => {
    setIsManualDate(true);
    setParsedDeadline(d);
    setValue("deadline", d ? format(d, "yyyy-MM-dd'T'HH:mm") : "", {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const due = deadlineValue ? new Date(deadlineValue) : null;
  const isDueOn = (day: Date) => due?.toDateString() === day.toDateString();

  /** Picks the day and keeps a time already chosen. */
  const setQuickDate = (type: QuickDay) => {
    const day = quickDay(type);
    if (due && hasClockTime(due))
      day.setHours(due.getHours(), due.getMinutes());
    setDeadline(day);
  };

  const setDueTime = (time: string) => {
    const day = due ? new Date(due) : quickDay("today");
    const [hours, minutes] = time ? time.split(":").map(Number) : [23, 59];
    day.setHours(hours, minutes, 0, 0);
    setDeadline(day);
  };

  const onSubmit = async (data: TaskFormValues) => {
    try {
      const supabase = createClient();

      if (userId) {
        let finalRecurrence = null;
        if (freq === "Daily") finalRecurrence = "FREQ=DAILY";
        else if (freq === "Monthly") finalRecurrence = "FREQ=MONTHLY";
        else if (freq === "Weekly") {
          finalRecurrence = "FREQ=WEEKLY";
          if (days.length > 0) finalRecurrence += `;BYDAY=${days.join(",")}`;
        } else if (freq === "Custom") {
          if (customInterval > 1) {
            finalRecurrence = `FREQ=${customFreq};INTERVAL=${customInterval}`;
          } else {
            finalRecurrence = customRRule.trim() || null;
          }
        }

        let finalTitle = data.title.trim();
        const parsedFromText =
          (parsedDeadline && !isManualDate) ||
          (!isManualRepeat && finalRecurrence) ||
          parsedDetailsRef.current.priority !== null ||
          parsedDetailsRef.current.estimate !== null ||
          parsedDetailsRef.current.category !== null;
        if (parsedFromText) {
          finalTitle = (
            await parseTaskText(finalTitle, {
              parseDates: !isManualDate,
              categories: categoriesList,
            })
          ).title;
        }

        const payload: Database["public"]["Tables"]["items"]["Insert"] = {
          user_id: userId,
          title: finalTitle || data.title.trim(),
          first_step: data.first_step?.trim() || null,
          ifthen_trigger: null,
          deadline: parsedDeadline ? parsedDeadline.toISOString() : null,
          start_date: parsedStartDate ? parsedStartDate.toISOString() : null,
          // Opt-in only: never derived from the due date.
          remind_at: remindAt ? new Date(remindAt).toISOString() : null,
          recurrence: finalRecurrence,
          category: data.category || "work",
          priority: data.priority ?? 4,
          time_estimate: timeEstimate,
          notes: data.notes?.trim() || null,
          subtasks: subtasks.filter((st) => st.text.trim() !== ""),
        };

        // INFRA-19: the status field on a new task is owned by the
        // lifecycle module — hand-write never happens.
        const insertPayload = taskToEdit ? payload : newTaskInsert(payload);

        // Show the result straight away and save in the background. The
        // list used to wait for the insert and then a full refetch (two
        // round trips to the database) before the task appeared.
        const id = taskToEdit?.id ?? crypto.randomUUID();
        const isEdit = Boolean(taskToEdit);
        const save = async () => {
          const nowIso = new Date().toISOString();
          if (!isEdit) {
            // A new task is saved like a capture: on this device first, then
            // synced. A failed insert used to take it back off the screen,
            // with only a toast's Retry holding it; offline, it was gone.
            insertNewTaskIntoCaches(queryClient, {
              ...insertPayload,
              id,
              created_at: nowIso,
              updated_at: nowIso,
            } as unknown as TaskRecord);
            const entry = enqueueRows(userId, payload.title, [
              { table: "items", row: { ...insertPayload, id } },
            ]);
            const { synced } = await flushOutbox(supabase, userId);
            if (synced.some((e) => e.id === entry.id)) {
              toast.success("Task added");
              if (onTaskAdded) onTaskAdded();
            } else {
              toast.success("Task added", {
                description:
                  "Saved on this device. It syncs when you're online.",
              });
            }
            return;
          }
          // An edit: shown at once, rolled back with a Retry if it fails.
          const rollback = updateTaskInCaches(
            queryClient,
            id,
            payload as Partial<TaskRecord>,
          );

          useAppStore.getState().markMutation();
          const { error } = await supabase
            .from("items")
            .update(payload)
            .eq("id", id);

          if (error) {
            rollback();
            logger.error("Save error:", error);
            // The panel is already closed, so the toast carries the retry.
            toast.error(`Couldn't save changes to “${payload.title}”`, {
              description: friendlyError(error),
              action: { label: "Retry", onClick: () => void save() },
            });
            return;
          }

          toast.success("Task updated");
          // Reconcile with the server's copy (defaults, triggers, ordering).
          if (onTaskAdded) onTaskAdded();
        };

        // save() updates the caches synchronously before its first await,
        // so the task is on screen by the time the panel closes.
        const pending = save();
        onClose();
        await pending;
      }
    } catch (err: unknown) {
      toast.error("Couldn't save the task", {
        description: friendlyError(err),
      });
    }
  };

  return (
    <>
      <Sheet
        isOpen={isOpen}
        onClose={handleClose}
        side
        title={taskToEdit ? "Task details" : "New task"}
        footer={
          <>
            {taskToEdit && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Move task to trash"
                onClick={() => setDeleteTaskConfirm(true)}
                className="-ml-2.5 !size-11 !rounded-full text-[var(--text-2)] hover:bg-[var(--status-danger-dim)] hover:text-[var(--status-danger)] md:-ml-4"
              >
                <Trash2 aria-hidden="true" className="size-5" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="panel"
              onClick={handleClose}
              className={taskToEdit ? undefined : "-ml-2.5 md:-ml-4"}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="task-form"
              variant="primary"
              size="panel"
              disabled={isSubmitting || !isValid}
              className="min-w-24 !px-6"
            >
              {isSubmitting ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : taskToEdit ? (
                "Save"
              ) : (
                "Add task"
              )}
            </Button>
          </>
        }
      >
        <form
          id="task-form"
          onSubmit={handleSubmit(onSubmit)}
          className="panel-groups"
        >
          <>
            {/* Compose: title and notes share one surface, the way
                Things and Todoist open a task — what it is, then context. */}
            <div className="task-compose">
              <Input
                aria-label="Task name"
                autoFocus
                data-autofocus="true"
                inputMode="text"
                autoCapitalize="sentences"
                placeholder="What needs to be done?"
                variant="title"
                className="task-compose-title"
                {...register("title", {
                  onChange: (e) => handleTitleChange(e.target.value),
                })}
                error={errors.title?.message}
                aria-invalid={!!errors.title}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSubmit(onSubmit)();
                  }
                }}
              />
              <label className="sr-only" htmlFor="task-notes">
                Notes
              </label>
              <TextareaAutosize
                data-testid="autosize-textarea"
                id="task-notes"
                placeholder="Add notes"
                {...register("notes")}
                minRows={1}
                className={cn(
                  "task-compose-notes resize-none",
                  errors.notes && "!border-[var(--status-danger)]",
                )}
                aria-invalid={!!errors.notes}
                aria-describedby={errors.notes ? `notes-error` : undefined}
              />
              {errors.notes && (
                <p
                  id="notes-error"
                  className="text-caption mt-1 text-[var(--status-danger)]"
                >
                  {errors.notes.message}
                </p>
              )}
            </div>

            <div role="group" aria-labelledby="task-when">
              <span id="task-when" className="panel-label">
                When
              </span>
              <div className="flex flex-wrap gap-2">
                {quickDays().map(({ id, label }) => {
                  const chosen = isDueOn(quickDay(id));
                  return (
                    <button
                      key={id}
                      type="button"
                      className="chip"
                      aria-pressed={chosen}
                      onClick={() =>
                        chosen ? setDeadline(null) : setQuickDate(id)
                      }
                    >
                      {label}
                    </button>
                  );
                })}
                <Popover
                  trigger={
                    <button
                      type="button"
                      aria-pressed={
                        due !== null &&
                        !quickDays().some(({ id }) => isDueOn(quickDay(id)))
                      }
                      aria-label={
                        due
                          ? `Pick a day, now ${format(due, "MMM d")}`
                          : "Pick a day"
                      }
                      className="chip"
                    >
                      <CalendarDays
                        aria-hidden="true"
                        className="size-[18px]"
                      />
                      {due &&
                      !quickDays().some(({ id }) => isDueOn(quickDay(id))) ? (
                        format(due, "MMM d")
                      ) : (
                        <span className="hidden md:inline">Pick a day</span>
                      )}
                    </button>
                  }
                  content={
                    <div className="w-[min(340px,calc(100vw-32px))] space-y-4 p-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQuickDate("next_week")}
                          className="chip chip-sm"
                        >
                          Next week
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeadline(null)}
                          className="chip chip-sm"
                        >
                          No date
                        </button>
                      </div>
                      <div className="grid gap-3">
                        <div>
                          <label className="field-label" htmlFor="task-due">
                            Due
                          </label>
                          <input
                            id="task-due"
                            type="datetime-local"
                            className={cn(
                              "input",
                              errors.deadline &&
                                "!border-[var(--status-danger)]",
                            )}
                            {...register("deadline", {
                              onChange: handleManualDateChange,
                            })}
                            aria-invalid={!!errors.deadline}
                            aria-describedby={
                              errors.deadline ? `deadline-error` : undefined
                            }
                          />
                          {errors.deadline && (
                            <p
                              id="deadline-error"
                              className="text-caption mt-1 text-[var(--status-danger)]"
                            >
                              {errors.deadline.message}
                            </p>
                          )}
                        </div>
                        <div>
                          <label className="field-label" htmlFor="task-start">
                            Hide until
                          </label>
                          <input
                            id="task-start"
                            type="datetime-local"
                            value={startDate || ""}
                            onChange={(e) => {
                              setStartDate(e.target.value);
                              setParsedStartDate(
                                e.target.value
                                  ? new Date(e.target.value)
                                  : null,
                              );
                            }}
                            className="input"
                          />
                        </div>
                      </div>
                    </div>
                  }
                />
              </div>
              <label className="panel-field panel-time mt-2.5">
                <Clock aria-hidden="true" />
                <input
                  type="time"
                  aria-label="Time"
                  value={due && hasClockTime(due) ? format(due, "HH:mm") : ""}
                  onChange={(e) => setDueTime(e.target.value)}
                />
              </label>
            </div>

            <div>
              <label className="panel-label" htmlFor="task-first-step">
                First step
              </label>
              <div
                className={cn(
                  "panel-field",
                  errors.first_step && "!border-[var(--status-danger)]",
                )}
              >
                <ArrowRight aria-hidden="true" />
                <input
                  id="task-first-step"
                  placeholder="The smallest way to start"
                  {...register("first_step")}
                  aria-invalid={!!errors.first_step}
                  aria-describedby={
                    errors.first_step ? `first_step-error` : undefined
                  }
                />
              </div>
              {errors.first_step && (
                <p
                  id="first_step-error"
                  className="text-caption mt-1 text-[var(--status-danger)]"
                >
                  {errors.first_step.message}
                </p>
              )}
            </div>

            <div role="group" aria-labelledby="task-priority">
              <span id="task-priority" className="panel-label">
                Priority
              </span>
              <div className="panel-chips panel-chips-tight">
                {PRIORITIES.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() =>
                      setValue(
                        "priority",
                        priorityValue === p.value ? null : p.value,
                        { shouldValidate: true, shouldDirty: true },
                      )
                    }
                    aria-pressed={priorityValue === p.value}
                    className="chip chip-k"
                    style={{ "--k": p.color } as React.CSSProperties}
                  >
                    <Flag aria-hidden="true" className="size-[17px]" />
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div role="group" aria-labelledby="task-category">
              <div className="flex items-start justify-between">
                <span id="task-category" className="panel-label">
                  Category
                </span>
                <button
                  type="button"
                  onClick={() => setIsAddingCategory(true)}
                  aria-label="New category"
                  className="-my-3 -mr-2 flex min-h-11 items-center gap-1 px-2 text-[length:var(--text-body)] text-[var(--text-2)] hover:text-[var(--text-1)]"
                >
                  <Plus aria-hidden="true" className="size-4" />
                  New
                </button>
              </div>
              <div className="panel-chips panel-chips-tight">
                {categoriesList.map((cat: string) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      setValue("category", categoryValue === cat ? "" : cat, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                    aria-pressed={categoryValue === cat}
                    className="chip chip-k capitalize"
                    style={
                      {
                        "--k": categoryInk(
                          cat,
                          userSettings?.do_category_colors,
                        ),
                      } as React.CSSProperties
                    }
                  >
                    {cat}
                  </button>
                ))}
                {isAddingCategory ? (
                  <input
                    autoFocus
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        // Adds the category, not the task.
                        e.preventDefault();
                        handleAddCategory();
                      }
                      if (e.key === "Escape") {
                        e.preventDefault();
                        setIsAddingCategory(false);
                      }
                    }}
                    onBlur={handleAddCategory}
                    placeholder="Name it"
                    aria-label="New category name"
                    className="input !min-h-11 !w-36 !rounded-full !text-[length:var(--text-body)]"
                  />
                ) : null}
              </div>
            </div>

            <div role="group" aria-labelledby="task-estimate">
              <span id="task-estimate" className="panel-label">
                How long
              </span>
              <div className="flex flex-wrap gap-2">
                {ESTIMATES.map(({ minutes, label }) => (
                  <button
                    key={minutes}
                    type="button"
                    className="chip"
                    aria-pressed={timeEstimate === minutes}
                    onClick={() =>
                      setTimeEstimate(timeEstimate === minutes ? null : minutes)
                    }
                  >
                    {label}
                  </button>
                ))}
                <label className="panel-field panel-field-sm">
                  <Timer aria-hidden="true" />
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    placeholder="Other"
                    aria-label="Estimate in minutes"
                    className="!w-12"
                    value={
                      timeEstimate === null ||
                      ESTIMATES.some((e) => e.minutes === timeEstimate)
                        ? ""
                        : timeEstimate
                    }
                    onChange={(e) =>
                      setTimeEstimate(
                        e.target.value ? parseInt(e.target.value) : null,
                      )
                    }
                  />
                  min
                </label>
              </div>
            </div>
            <div role="group" aria-labelledby="task-steps">
              <span id="task-steps" className="panel-label">
                Steps
                {subtasks.length > 0 &&
                  `, ${subtasks.filter((st) => st.completed).length} of ${subtasks.length}`}
              </span>
              <div className="panel-box">
                {subtasks.map((st, i) => (
                  <div key={st.id || i} className="panel-row group">
                    <button
                      type="button"
                      onClick={() => {
                        setSubtasks(
                          subtasks.map((st, idx) =>
                            idx === i
                              ? { ...st, completed: !st.completed }
                              : st,
                          ),
                        );
                      }}
                      role="checkbox"
                      aria-checked={st.completed}
                      aria-label={st.text ? `Done: ${st.text}` : "Step done"}
                      className={cn(
                        "task-check !mt-0",
                        st.completed && "checked",
                      )}
                    >
                      {st.completed && <Enso size={33} draw />}
                    </button>
                    <input
                      value={st.text}
                      onChange={(e) => {
                        setSubtasks(
                          subtasks.map((st, idx) =>
                            idx === i ? { ...st, text: e.target.value } : st,
                          ),
                        );
                      }}
                      // A step just added is ready to be written.
                      autoFocus={!st.text}
                      placeholder="What's the step?"
                      aria-label="Step"
                      className={cn(
                        "min-h-11 min-w-0 flex-1 bg-transparent text-[var(--text-1)] outline-none placeholder:text-[var(--text-3)]",
                        st.completed && "text-[var(--text-2)] line-through",
                      )}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setSubtasks(subtasks.filter((_, idx) => idx !== i))
                      }
                      aria-label="Remove step"
                      className="row-actions -mr-3 flex size-11 items-center justify-center rounded-full text-[var(--text-3)] transition-colors hover:text-[var(--status-danger)]"
                    >
                      <X aria-hidden="true" className="size-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setSubtasks([
                      ...subtasks,
                      { id: Date.now().toString(), text: "", completed: false },
                    ])
                  }
                  className="panel-row !text-[var(--text-2)]"
                >
                  <Plus aria-hidden="true" />
                  Add a step
                </button>
              </div>
            </div>

            <div className="panel-box">
              <RemindMeRow
                value={remindAt}
                onChange={setRemindAt}
                settings={userSettings}
              />
              <Popover
                block
                trigger={
                  <button type="button" className="panel-row">
                    <Repeat aria-hidden="true" />
                    <span className="flex-1">Repeat</span>
                    <span
                      className={
                        freq === "Does not repeat"
                          ? "text-[var(--text-2)]"
                          : "font-medium"
                      }
                    >
                      {freq === "Does not repeat" ? "Never" : freq}
                    </span>
                  </button>
                }
                content={
                  <div className="w-[min(320px,calc(100vw-32px))] p-3">
                    <div className="mb-3 flex flex-wrap gap-1.5">
                      {[
                        "Does not repeat",
                        "Daily",
                        "Weekly",
                        "Monthly",
                        "Custom",
                      ].map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => {
                            setIsManualRepeat(true);
                            setFreq(f);
                          }}
                          aria-pressed={freq === f}
                          className="chip chip-sm"
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    {freq === "Weekly" && (
                      <div className="flex flex-wrap gap-1">
                        {[
                          { l: "Mo", v: "MO" },
                          { l: "Tu", v: "TU" },
                          { l: "We", v: "WE" },
                          { l: "Th", v: "TH" },
                          { l: "Fr", v: "FR" },
                          { l: "Sa", v: "SA" },
                          { l: "Su", v: "SU" },
                        ].map((d) => (
                          <button
                            key={d.v}
                            type="button"
                            onClick={() => {
                              setIsManualRepeat(true);
                              setDays((prev) =>
                                prev.includes(d.v)
                                  ? prev.filter((x) => x !== d.v)
                                  : [...prev, d.v],
                              );
                            }}
                            aria-pressed={days.includes(d.v)}
                            className="chip chip-sm !min-w-10 justify-center !px-0"
                          >
                            {d.l}
                          </button>
                        ))}
                      </div>
                    )}
                    {freq === "Custom" && (
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-[length:var(--text-ui)] text-[var(--text-3)]">
                          Every
                        </span>
                        <input
                          type="number"
                          min="1"
                          value={customInterval}
                          onChange={(e) => {
                            setIsManualRepeat(true);
                            setCustomInterval(
                              Math.max(1, parseInt(e.target.value) || 1),
                            );
                          }}
                          aria-label="Repeat interval"
                          className="input !w-16 !px-2 !py-2 !text-center !text-[length:var(--text-ui)]"
                        />
                        <Dropdown
                          variant="select"
                          value={customFreq}
                          onChange={(value) => {
                            setIsManualRepeat(true);
                            setCustomFreq(value);
                          }}
                          options={[
                            { value: "DAILY", label: "Days" },
                            { value: "WEEKLY", label: "Weeks" },
                            { value: "MONTHLY", label: "Months" },
                            { value: "YEARLY", label: "Years" },
                          ]}
                          aria-label="Repeat unit"
                          className="!w-32"
                        />
                      </div>
                    )}
                    {freq === "Custom" &&
                      customRRule &&
                      customInterval === 1 && (
                        // A parsed rule like "on the 1st" has no control
                        // of its own; say what will repeat.
                        <p className="mt-2 text-[length:var(--text-meta)] text-[var(--text-3)]">
                          {formatRRule(customRRule)}
                        </p>
                      )}
                  </div>
                }
              />
              {/* Focus-timer minutes add up here (session_logs trigger). */}
              {taskToEdit?.time_spent_minutes ? (
                <div className="panel-row">
                  <Timer aria-hidden="true" />
                  <span className="flex-1">Time spent</span>
                  <span className="text-[var(--text-2)] tabular-nums">
                    {formatMinutes(taskToEdit.time_spent_minutes)}
                  </span>
                </div>
              ) : null}
            </div>
          </>
        </form>
      </Sheet>
      <ConfirmModal
        isOpen={deleteTaskConfirm}
        onClose={() => setDeleteTaskConfirm(false)}
        onConfirm={confirmDelete}
        title="Move task to trash?"
        description="This task will leave active views and can be restored from Trash."
        confirmLabel="Move to trash"
        confirmDestructive
      />
      <ConfirmModal
        isOpen={showUnsavedWarning}
        onClose={() => setShowUnsavedWarning(false)}
        onConfirm={() => {
          setShowUnsavedWarning(false);
          onClose();
        }}
        title="Discard changes?"
        description="Your edits to this task haven't been saved."
        confirmLabel="Discard"
        confirmDestructive={false}
      />
    </>
  );
}
