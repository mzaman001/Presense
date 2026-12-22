"use client";

import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  Clock3,
  CloudSun,
  Frown,
  HelpCircle,
  Hourglass,
  Layers,
  Play,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/store/useAppStore";
import { createClient, safeMutate } from "@/lib/supabase";
import {
  readSubtasks,
  removeTaskFromCaches,
  updateTaskInCaches,
  type TaskRecord,
} from "@/lib/task-cache";
import { freshStartPatch, keepAsIsPatch, notNowPatch } from "@/lib/stuck-tasks";
import { moveItemToTrashPatch, restoreItemPatch } from "@/lib/item-lifecycle";

type Reason =
  "too_big" | "unclear" | "boring" | "dread" | "dont_want" | "waiting";

/**
 * The reasons map onto the task-aversiveness dimensions that best predict
 * putting a task off (Blunt & Pychyl 2000), including the two a simple
 * "too big / unclear / boring" list misses: resentment and lack of meaning
 * ("I don't really want to"), which call for dropping or reframing the
 * task rather than a timer.
 */
const REASONS: {
  id: Reason;
  label: string;
  hint: string;
  /** The button once it's picked. */
  next: string;
  icon: LucideIcon;
  color: string;
}[] = [
  {
    id: "too_big",
    label: "It's too big",
    hint: "Break off a small piece",
    next: "Break it down",
    icon: Layers,
    color: "var(--cat-work)",
  },
  {
    id: "unclear",
    label: "It's unclear",
    hint: "Say what done looks like",
    next: "Describe done",
    icon: HelpCircle,
    color: "var(--cat-personal)",
  },
  {
    id: "boring",
    label: "It's boring",
    hint: "Five minutes, then stop",
    next: "Start 5 min",
    icon: Clock3,
    color: "var(--cat-errand)",
  },
  {
    id: "dread",
    label: "I'm dreading it",
    hint: "Aim for a bad first version",
    next: "Start rough",
    icon: Frown,
    color: "var(--cat-study)",
  },
  {
    id: "dont_want",
    label: "I don't want to",
    hint: "Let it go, or say why not",
    next: "Decide now",
    icon: CloudSun,
    color: "var(--cat-health)",
  },
  {
    id: "waiting",
    label: "I'm waiting",
    hint: "Park it until then",
    next: "Park it",
    icon: Hourglass,
    color: "var(--cat-work)",
  },
];

const FORM_ID = "stuck-form";
const introClass = "text-[length:var(--text-md)] text-[var(--text-2)]";

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

/**
 * "What's in the way?" for a task that keeps getting put off. It asks
 * rather than nags: one question, a small concrete fix for the answer, and
 * "Not now" / "Keep as is" always there. It says how often the task has
 * moved once, as a fact about the task, never as a tally on the person.
 */
export function StuckTaskHelp() {
  // Separate selectors: one returning a fresh object each time would
  // re-render forever.
  const task = useAppStore((s) => s.stuckHelpTask);
  const setStuckHelpTask = useAppStore((s) => s.setStuckHelpTask);
  const setActiveTimer = useAppStore((s) => s.setActiveTimer);
  if (!task) return null;
  const close = () => setStuckHelpTask(null);
  return (
    <StuckTaskHelpSheet
      key={task.id}
      task={task}
      onClose={close}
      onStartTimer={(minutes, firstStep) =>
        setActiveTimer({
          taskId: task.id,
          taskTitle: task.title,
          firstStep: firstStep ?? task.first_step,
          minutes,
        })
      }
    />
  );
}

function StuckTaskHelpSheet({
  task,
  onClose,
  onStartTimer,
}: {
  task: TaskRecord;
  onClose: () => void;
  onStartTimer: (minutes: number, firstStep?: string | null) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const markMutation = useAppStore((s) => s.markMutation);
  const [picked, setPicked] = useState<Reason | null>(null);
  // The picked reason's own form, once the main button is pressed.
  const [reason, setReason] = useState<Reason | null>(null);
  const [saving, setSaving] = useState(false);

  const [steps, setSteps] = useState(["", "", ""]);
  const [doneLooksLike, setDoneLooksLike] = useState("");
  const [firstStep, setFirstStep] = useState("");
  const [roughStart, setRoughStart] = useState(
    "Write a rough, ugly first version",
  );
  const [why, setWhy] = useState("");
  const [waitingOn, setWaitingOn] = useState("");
  const [followUp, setFollowUp] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toLocaleDateString("en-CA");
  });

  /** Saves a change to the task, updating every cached list first. */
  const save = async (
    patch: Partial<TaskRecord>,
    message?: string,
  ): Promise<boolean> => {
    setSaving(true);
    const rollback = updateTaskInCaches(queryClient, task.id, patch);
    const { success } = await safeMutate(
      () => supabase.from("items").update(patch).eq("id", task.id),
      "Couldn't save that",
    );
    setSaving(false);
    if (!success) {
      rollback();
      return false;
    }
    markMutation("items");
    if (message) toast.success(message);
    return true;
  };

  const fix = async (patch: Partial<TaskRecord>, message: string) => {
    if (await save({ ...patch, ...freshStartPatch() }, message)) onClose();
  };

  const prependNote = (line: string) =>
    task.notes ? `${line}\n\n${task.notes}` : line;

  const letGo = async () => {
    setSaving(true);
    const rollback = removeTaskFromCaches(queryClient, task.id);
    const { success } = await safeMutate(
      () =>
        supabase.from("items").update(moveItemToTrashPatch()).eq("id", task.id),
      "Couldn't drop the task",
    );
    setSaving(false);
    if (!success) return rollback();
    markMutation("items");
    onClose();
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
                .eq("id", task.id),
            "Failed to undo",
          );
          if (restored) {
            markMutation("items");
            rollback();
          }
        },
      },
    });
  };

  const pickedReason = REASONS.find((r) => r.id === picked);
  const next = async () => {
    // Boring needs no form: a short timer is the whole answer.
    if (picked !== "boring") return setReason(picked);
    if (await save(freshStartPatch())) {
      onClose();
      onStartTimer(5);
    }
  };

  const body = (() => {
    switch (reason) {
      case null:
        return (
          <div className="panel-choices" role="group" aria-label="Reasons">
            {REASONS.map(({ id, label, hint, icon: Icon, color }) => (
              <button
                key={id}
                type="button"
                aria-pressed={picked === id}
                onClick={() => setPicked(id)}
                className="panel-choice"
                style={{ "--k": color } as React.CSSProperties}
              >
                <span className="icon-chip">
                  <Icon aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <b>{label}</b>
                  <small>{hint}</small>
                </span>
              </button>
            ))}
          </div>
        );

      case "too_big": {
        const filled = steps.map((s) => s.trim()).filter(Boolean);
        return (
          <form
            id={FORM_ID}
            className="panel-groups"
            onSubmit={(e) => {
              e.preventDefault();
              if (!filled.length) return;
              void fix(
                {
                  subtasks: [
                    ...readSubtasks(task.subtasks),
                    ...filled.map((text) => ({ text, completed: false })),
                    // Plain { text, completed } objects: valid jsonb, but the
                    // Subtask interface has no index signature for Json.
                  ] as unknown as TaskRecord["subtasks"],
                  first_step: filled[0],
                },
                `Broken down. First step: ${filled[0]}`,
              );
            }}
          >
            <p className={introClass}>
              Just the next one to three steps, each small enough to start
              without thinking. Only the first one has to be clear.
            </p>
            {steps.map((value, i) => (
              <Field key={i} label={`Step ${i + 1}${i ? " (optional)" : ""}`}>
                <input
                  className="input"
                  value={value}
                  autoFocus={i === 0}
                  maxLength={200}
                  onChange={(e) =>
                    setSteps((prev) =>
                      prev.map((s, j) => (j === i ? e.target.value : s)),
                    )
                  }
                />
              </Field>
            ))}
          </form>
        );
      }

      case "unclear":
        return (
          <form
            id={FORM_ID}
            className="panel-groups"
            onSubmit={(e) => {
              e.preventDefault();
              if (!doneLooksLike.trim()) return;
              void fix(
                {
                  notes: prependNote(`Done when: ${doneLooksLike.trim()}`),
                  ...(firstStep.trim() ? { first_step: firstStep.trim() } : {}),
                },
                "Clearer now",
              );
            }}
          >
            <Field label="What does done look like?">
              <input
                className="input"
                autoFocus
                maxLength={300}
                value={doneLooksLike}
                onChange={(e) => setDoneLooksLike(e.target.value)}
                placeholder="e.g. the form is sent and I have the receipt"
              />
            </Field>
            <Field label="What would you need to find out first? (optional)">
              <input
                className="input"
                maxLength={200}
                value={firstStep}
                onChange={(e) => setFirstStep(e.target.value)}
                placeholder="e.g. Find out which form they need"
              />
            </Field>
          </form>
        );

      case "boring":
        return null;

      case "dread":
        return (
          <form
            id={FORM_ID}
            className="panel-groups"
            onSubmit={async (e) => {
              e.preventDefault();
              const step = roughStart.trim();
              if (
                await save({
                  ...freshStartPatch(),
                  ...(step ? { first_step: step } : {}),
                })
              ) {
                onClose();
                onStartTimer(2, step || null);
              }
            }}
          >
            <p className={introClass}>
              The dread is usually worse than the task. Aim for a bad version in
              two minutes. Nobody sees it, and it&apos;s easier to fix something
              than to start from nothing.
            </p>
            <Field label="Your first step">
              <input
                className="input"
                maxLength={200}
                value={roughStart}
                onChange={(e) => setRoughStart(e.target.value)}
              />
            </Field>
          </form>
        );

      case "dont_want":
        return (
          <div className="panel-groups">
            <p className={introClass}>
              Not everything on the list has to happen. Deciding is progress
              too.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                className="!h-12 !rounded-[15px]"
                disabled={saving}
                onClick={() => void letGo()}
              >
                <Trash2 aria-hidden="true" className="size-4" /> Let it go
              </Button>
              <Button
                variant="secondary"
                className="!h-12 !rounded-[15px]"
                disabled={saving}
                onClick={() =>
                  void fix(
                    { deadline: null, snoozed_until: null },
                    "Moved to Someday",
                  )
                }
              >
                <CloudSun aria-hidden="true" className="size-4" /> Someday
              </Button>
            </div>
            <form
              id={FORM_ID}
              onSubmit={(e) => {
                e.preventDefault();
                if (!why.trim()) return;
                void fix(
                  { notes: prependNote(`Why it matters: ${why.trim()}`) },
                  "Noted why it matters",
                );
              }}
            >
              <Field label="Or keep it, and note why it matters">
                <input
                  className="input"
                  maxLength={300}
                  value={why}
                  onChange={(e) => setWhy(e.target.value)}
                  placeholder="e.g. so the landlord returns the deposit"
                />
              </Field>
            </form>
          </div>
        );

      case "waiting":
        return (
          <form
            id={FORM_ID}
            className="panel-groups"
            onSubmit={(e) => {
              e.preventDefault();
              const [y, mo, d] = followUp.split("-").map(Number);
              const at = new Date(y, mo - 1, d, 9, 0, 0);
              void fix(
                {
                  snoozed_until: at.toISOString(),
                  ...(waitingOn.trim()
                    ? { notes: prependNote(`Waiting on: ${waitingOn.trim()}`) }
                    : {}),
                },
                `Parked until ${at.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}`,
              );
            }}
          >
            <Field label="What are you waiting on? (optional)">
              <input
                className="input"
                autoFocus
                maxLength={200}
                value={waitingOn}
                onChange={(e) => setWaitingOn(e.target.value)}
                placeholder="e.g. Sam's reply about the quote"
              />
            </Field>
            <Field label="Bring it back on">
              <input
                type="date"
                className="input"
                value={followUp}
                min={new Date().toLocaleDateString("en-CA")}
                onChange={(e) => e.target.value && setFollowUp(e.target.value)}
              />
            </Field>
          </form>
        );
    }
  })();

  // The primary button for the open form: its label, and whether it's ready.
  const submit: Record<Reason, [label: string, ready: boolean]> = {
    too_big: ["Save steps", steps.some((s) => s.trim())],
    unclear: ["Save", Boolean(doneLooksLike.trim())],
    boring: ["Start 5 min", true],
    dread: ["Start 2 minutes", true],
    dont_want: ["Keep it", Boolean(why.trim())],
    waiting: ["Park it", true],
  };
  const times =
    (task.defer_count ?? 0) > 1 ? `${task.defer_count} times` : "again";

  return (
    <Sheet
      isOpen
      onClose={onClose}
      title="What's in the way?"
      subtitle={
        reason
          ? task.title
          : `“${task.title}” has moved ${times}. That usually says something about the task, not about you.`
      }
      footer={
        reason ? (
          <>
            <Button
              variant="ghost"
              size="panel"
              onClick={() => setReason(null)}
              className="-ml-2.5 md:-ml-4"
            >
              <ChevronLeft aria-hidden="true" className="size-4" /> Back
            </Button>
            <Button
              type="submit"
              form={FORM_ID}
              size="panel"
              disabled={!submit[reason][1] || saving}
              className="!px-6"
            >
              {reason === "dread" && (
                <Play aria-hidden="true" className="size-4" />
              )}
              {submit[reason][0]}
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              size="panel"
              disabled={saving}
              onClick={async () => {
                if (await save(notNowPatch(task))) onClose();
              }}
              className="-ml-2.5 md:-ml-4"
            >
              Not now
            </Button>
            <Button
              variant="ghost"
              size="panel"
              disabled={saving}
              onClick={async () => {
                if (await save(keepAsIsPatch())) onClose();
              }}
            >
              Keep as is
            </Button>
            <Button
              size="panel"
              disabled={!picked || saving}
              onClick={() => void next()}
              className="!px-4 md:!px-5"
            >
              {pickedReason?.next ?? "Next"}
            </Button>
          </>
        )
      }
    >
      {body}
    </Sheet>
  );
}
