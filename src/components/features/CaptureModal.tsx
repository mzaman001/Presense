"use client";
import {
  clearCaptureDraft,
  loadCaptureDraft,
  saveCaptureDraft,
} from "@/lib/capture-draft";
import { useUserId } from "@/components/providers/SessionProvider";
import { logger } from "@/lib/logger";

import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { m } from "framer-motion";
import { useAppStore } from "@/store/useAppStore";
import { useShallow } from "zustand/shallow"; // PERF-14: partial subscription
import { createClient } from "@/lib/supabase";
import { useQueryClient } from "@tanstack/react-query";
import { routeCapture } from "@/lib/capture-router";
import {
  enqueueCapture,
  flushOutbox,
  invalidateForCaptures,
} from "@/lib/capture-outbox";
import { formatRRule } from "@/lib/utils";
import {
  Brain,
  Calendar,
  Check,
  Flag,
  Inbox,
  Loader2,
  MessageSquare,
  Mic,
  Repeat,
  Tag,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import type { RoutedItem } from "@/lib/capture-router";
import { editCaptureItem, withDestination } from "@/lib/capture-destination";
import { ModalErrorBoundary } from "@/components/ui/ModalErrorBoundary";
import { Sheet } from "@/components/ui/Sheet";
import { useHaptics } from "@/hooks/useHaptics";
import { useSpeechCapture } from "@/hooks/useSpeechCapture";
import { joinSpokenSegments } from "@/lib/nlp/spoken";
import {
  categoryInk,
  DEFAULT_DO_CATEGORIES,
  PRIORITIES,
} from "@/lib/constants";
import { understoodRanges } from "@/lib/understood";
import { Button } from "@/components/ui/button";
import { Icon as UiIcon } from "@/components/ui/Icon";

type DestinationId = RoutedItem["destinationId"];

/** Order is the Alt+1…4 shortcut order. Icons match the navigation. */
const DESTINATIONS: {
  id: DestinationId;
  label: string;
  icon: LucideIcon;
  color: string;
}[] = [
  { id: "do", label: "Do", icon: Check, color: "var(--cat-work)" },
  {
    id: "think",
    label: "Think",
    icon: MessageSquare,
    color: "var(--cat-study)",
  },
  {
    id: "locations",
    label: "Remember",
    icon: Brain,
    color: "var(--cat-personal)",
  },
  { id: "inbox", label: "Inbox", icon: Inbox, color: "var(--cat-errand)" },
];

const destinationMeta = (id: DestinationId) =>
  DESTINATIONS.find((d) => d.id === id) ?? DESTINATIONS[3];

/**
 * The plain "Saved to…" toast, so opening capture again can clear it: on a
 * phone it covers the panel's date row. The offline one isn't kept here and
 * stays, since it says something the user may not have read yet. Outside the
 * component, which is gone by then.
 */
let savedToast: string | number | null = null;

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

function formatCaptureDeadline(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  const isToday = d.toDateString() === now.toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow = d.toDateString() === tomorrow.toDateString();

  if (isToday) return `Today ${time}`;
  if (isTomorrow) return `Tomorrow ${time}`;

  const diffDays = (d.getTime() - now.getTime()) / (1000 * 3600 * 24);
  if (diffDays > 0 && diffDays < 7) {
    return `${d.toLocaleDateString("en-US", { weekday: "long" })} ${time}`;
  }
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${time}`;
}

const toLocalISOString = (date: Date) => {
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/**
 * Overrides are keyed by item index and only apply while the capture still
 * splits into the same number of items, so editing the text never carries a
 * choice onto the wrong item.
 */
type Overrides = { count: number; byIndex: Record<number, DestinationId> };

function applyOverrides(items: RoutedItem[], overrides: Overrides) {
  if (overrides.count !== items.length) return items;
  return items.map((item, i) =>
    overrides.byIndex[i] ? withDestination(item, overrides.byIndex[i]) : item,
  );
}

const isMac = () =>
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform);

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-[var(--border-default)] px-1.5 font-sans text-[length:var(--text-meta)] font-medium whitespace-nowrap text-[var(--text-2)] tabular-nums">
      {children}
    </kbd>
  );
}

/** The four spaces as one radio group, each in its own colour. */
function DestinationPicker({
  value,
  onChange,
}: {
  value: DestinationId;
  onChange: (id: DestinationId) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (from: number, delta: number) => {
    const next = (from + delta + DESTINATIONS.length) % DESTINATIONS.length;
    onChange(DESTINATIONS[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label="Save to"
      className="panel-chips panel-chips-tight"
    >
      {DESTINATIONS.map((d, i) => {
        const selected = d.id === value;
        return (
          <button
            key={d.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(d.id)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                move(i, 1);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                move(i, -1);
              }
            }}
            className="chip chip-k"
            style={{ "--k": d.color } as React.CSSProperties}
          >
            <UiIcon className="size-[18px] shrink-0" icon={d.icon} />
            {d.label}
          </button>
        );
      })}
    </div>
  );
}

function MetaRow({
  icon,
  label,
  children,
}: {
  icon: LucideIcon;
  /** What it is, for the rows whose value doesn't say. */
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="panel-row !min-h-[52px]">
      <UiIcon icon={icon} />
      <span className="flex-1">{label ?? children}</span>
      {label && children}
    </div>
  );
}

const PRIORITY_LABEL = { 1: "Urgent", 2: "High", 3: "Medium", 4: "Low" };

function formatEstimate(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** What the router understood about one item, beyond where it goes. */
function ItemMeta({
  item,
  onChangeDate,
}: {
  item: RoutedItem;
  onChangeDate?: () => void;
}) {
  const colors = useAppStore((s) => s.userSettings?.do_category_colors);
  // Inbox saves these too, so it shows them.
  const isTask = item.destinationId === "do" || item.destinationId === "inbox";
  const priority = PRIORITIES.find((p) => p.value === item.priority);
  const rows = [
    isTask && item.deadline && (
      <div key="date" className="panel-row !min-h-[52px]">
        <UiIcon icon={Calendar} />
        <span className="flex-1">{formatCaptureDeadline(item.deadline)}</span>
        {onChangeDate && (
          <button
            type="button"
            onClick={onChangeDate}
            className="-my-2 -mr-2 min-h-11 px-2 text-[length:var(--text-body)] text-[var(--text-2)] hover:text-[var(--text-1)]"
          >
            Change
          </button>
        )}
      </div>
    ),
    isTask && item.recurrence && (
      <MetaRow key="repeat" icon={Repeat}>
        {formatRRule(item.recurrence)}
      </MetaRow>
    ),
    isTask && item.category && (
      <MetaRow key="category" icon={Tag} label="Category">
        <span
          className="label-chip capitalize"
          style={
            { "--k": categoryInk(item.category, colors) } as React.CSSProperties
          }
        >
          <i aria-hidden="true" />
          {item.category}
        </span>
      </MetaRow>
    ),
    isTask && priority && (
      <MetaRow key="priority" icon={Flag} label="Priority">
        <span
          className="label-chip"
          style={{ "--k": priority.color } as React.CSSProperties}
        >
          <i aria-hidden="true" />
          {priority.label}
        </span>
      </MetaRow>
    ),
    isTask && item.estimateMinutes && (
      <MetaRow key="estimate" icon={Timer}>
        {formatEstimate(item.estimateMinutes)}
      </MetaRow>
    ),
    item.destinationId === "locations" && item.item_name && (
      <MetaRow key="item" icon={Tag}>
        {item.item_name}
      </MetaRow>
    ),
  ].filter(Boolean);
  return rows.length > 0 ? <div className="panel-box">{rows}</div> : null;
}

/** The typed line again, invisible, with the understood words underlined. */
function Understood({ text, title }: { text: string; title?: string }) {
  const ranges = title === undefined ? [] : understoodRanges(text, title);
  const lastEnd = ranges.at(-1)?.[1] ?? 0;
  return (
    <div aria-hidden="true">
      {ranges.map(([start, end], i) => (
        <span key={start}>
          {text.slice(ranges[i - 1]?.[1] ?? 0, start)}
          <mark>{text.slice(start, end)}</mark>
        </span>
      ))}
      {text.slice(lastEnd)}
      {/* Keeps a line's height when it is empty. */}
      {"\u200b"}
    </div>
  );
}

function describeItem(item: RoutedItem) {
  const parts = [`Saves to ${destinationMeta(item.destinationId).label}`];
  const isTask = item.destinationId === "do" || item.destinationId === "inbox";
  if (isTask && item.deadline) {
    parts.push(`due ${formatCaptureDeadline(item.deadline)}`);
  }
  if (isTask && item.category) {
    parts.push(`in ${item.category}`);
  }
  if (isTask && item.priority) {
    parts.push(`${PRIORITY_LABEL[item.priority].toLowerCase()} priority`);
  }
  if (isTask && item.estimateMinutes) {
    parts.push(`about ${formatEstimate(item.estimateMinutes)}`);
  }
  return parts.join(", ");
}

export function CaptureModal() {
  const userId = useUserId();
  const {
    isCaptureModalOpen,
    setCaptureModalOpen,
    userSettings,
    captureModalPrefill,
    setCaptureModalPrefill,
  } = useAppStore(
    useShallow((s) => ({
      isCaptureModalOpen: s.isCaptureModalOpen,
      setCaptureModalOpen: s.setCaptureModalOpen,
      userSettings: s.userSettings,
      captureModalPrefill: s.captureModalPrefill,
      setCaptureModalPrefill: s.setCaptureModalPrefill,
    })),
  );
  // Seeded from the store so a prefilled open (PWA shortcut, calendar slot)
  // renders with its text already in place rather than setting it in an effect.
  // Otherwise whatever was left unsaved last time comes back.
  const [input, setInput] = useState(
    () => captureModalPrefill ?? loadCaptureDraft(userId),
  );
  // The live parse of `input`. The router is local (keywords + chrono), so it
  // re-runs as the user types; `forText` says which text it describes.
  const [preview, setPreview] = useState<{
    items: RoutedItem[];
    forText: string;
  } | null>(null);
  const [overrides, setOverrides] = useState<Overrides>({
    count: 0,
    byIndex: {},
  });
  // "review" is the opt-in editable form; saving is the default path.
  const [reviewItems, setReviewItems] = useState<RoutedItem[] | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savedTo, setSavedTo] = useState<string | null>(null);
  // Re-entry guard: a held Enter (OS key-repeat) or a double-click fires
  // before React re-renders the disabled state, which used to double-insert.
  const savingRef = useRef(false);
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const haptics = useHaptics();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [mac] = useState(isMac);

  // The prefill is seeded into state above and cleared here once, on mount.
  useEffect(() => {
    if (captureModalPrefill) setCaptureModalPrefill(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isCaptureModalOpen || savedToast === null) return;
    toast.dismiss(savedToast);
    savedToast = null;
  }, [isCaptureModalOpen]);

  useEffect(() => {
    if (!input.trim()) return;
    let cancelled = false;
    const text = input;
    const timer = setTimeout(() => {
      routeCapture(text, userSettings || {})
        .then((items) => {
          if (!cancelled) setPreview({ items, forText: text });
        })
        .catch(() => {
          // A failed parse leaves the last preview; saving re-routes anyway.
        });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [input, userSettings]);

  const hasText = input.trim().length > 0;
  const previewItems =
    hasText && preview ? applyOverrides(preview.items, overrides) : null;
  const primary = previewItems?.[0];

  const handleInputChange = (value: string) => {
    setInput(value);
    saveCaptureDraft(userId, value);
    if (!value.trim()) setPreview(null);
  };

  // Voice: spoken words are appended to whatever was already typed, with
  // pauses turned into the sentence breaks the router splits on.
  const categories = userSettings?.do_categories ?? DEFAULT_DO_CATEGORIES;
  const speechBaseRef = useRef("");
  const speech = useSpeechCapture({
    phrases: categories,
    onSegments: (segments) => {
      const spoken = joinSpokenSegments(segments, categories);
      const base = speechBaseRef.current;
      handleInputChange(base ? `${base} ${spoken}` : spoken);
    },
    onError: (error) => {
      if (error === "denied") {
        toast.error("Microphone is blocked", {
          description: "Allow it in your browser's site settings to speak.",
        });
      } else if (error === "unavailable") {
        toast.error("Voice isn't available here", {
          description:
            "This browser can't turn speech into text right now. Type it instead.",
        });
      } else if (error === "failed") {
        toast.error("Couldn't start voice capture. Type it instead.");
      }
    },
  });
  const toggleSpeech = () => {
    if (speech.listening) {
      speech.stop();
      inputRef.current?.focus();
      return;
    }
    speechBaseRef.current = input.trim();
    haptics.light();
    speech.start();
  };

  const setDestination = useCallback(
    (index: number | "all", id: DestinationId) => {
      const count = preview?.items.length ?? 1;
      setOverrides((prev) => {
        const byIndex = prev.count === count ? { ...prev.byIndex } : {};
        if (index === "all") {
          for (let i = 0; i < count; i++) byIndex[i] = id;
        } else {
          byIndex[index] = id;
        }
        return { count, byIndex };
      });
    },
    [preview],
  );

  /**
   * Saves on this device first (capture-outbox), then syncs. The capture is
   * safe the moment this returns, online or not; CaptureSync retries
   * anything that didn't reach the database. It used to wait on the network
   * and, on failure, drop the user into a form with an error.
   */
  const persistItems = useCallback(
    (items: RoutedItem[], text: string) => {
      enqueueCapture(userId, text, items);
      void flushOutbox(supabase, userId).then(({ synced }) => {
        // Refresh the lists these captures landed in. Waiting for the
        // Realtime echo left them missing: our own echo is ignored when it
        // lands within the echo window.
        if (synced.length) invalidateForCaptures(queryClient, synced);
      });
    },
    [supabase, userId, queryClient],
  );

  /** The items to save: the live preview if it matches the text, else fresh. */
  const resolveItems = useCallback(async () => {
    const base =
      preview && preview.forText === input
        ? preview.items
        : await routeCapture(input, userSettings || {});
    return applyOverrides(base, overrides);
  }, [preview, input, userSettings, overrides]);

  const finishSaved = useCallback(
    (items: RoutedItem[]) => {
      const labels = [
        ...new Set(items.map((i) => destinationMeta(i.destinationId).label)),
      ];
      const where = labels.join(" and ");
      setSavedTo(where);
      haptics.success();
      if (navigator.onLine) savedToast = toast.success(`Saved to ${where}`);
      else
        toast.success(`Saved to ${where}`, {
          description: "Saved on this device. It syncs when you're online.",
        });
      setTimeout(() => setCaptureModalOpen(false), 800);
    },
    [haptics, setCaptureModalOpen],
  );

  const runSave = useCallback(
    async (getItems: () => Promise<RoutedItem[]>) => {
      if (savingRef.current) return;
      savingRef.current = true;
      setIsSaving(true);
      const text = input;
      let items: RoutedItem[];
      try {
        items = await getItems();
      } catch (e: unknown) {
        // Sorting failed (e.g. offline before the date parser has loaded).
        // Never lose the thought: keep it word for word in Inbox, to sort
        // later, instead of stopping the user with a form.
        logger.warn("[capture] routing failed, saving to Inbox:", e);
        items = [
          {
            type: "unknown",
            title: text.trim(),
            destination: "Inbox",
            destinationId: "inbox",
            confidence: 0.1,
            reason: "route_request_failed",
          },
        ];
      }
      persistItems(items, text);
      // Saved (on this device at least): no longer a draft.
      clearCaptureDraft(userId);
      setIsSaving(false);
      finishSaved(items);
    },
    [input, persistItems, finishSaved, userId],
  );

  const stopSpeech = speech.stop;
  const handleSave = useCallback(() => {
    if (!input.trim()) return;
    stopSpeech();
    void runSave(resolveItems);
  }, [input, runSave, resolveItems, stopSpeech]);

  const handleSaveReview = useCallback(() => {
    if (!reviewItems) return;
    const items = reviewItems;
    void runSave(async () => items);
  }, [reviewItems, runSave]);

  const openReview = useCallback(async () => {
    if (!input.trim() || savingRef.current) return;
    try {
      setReviewItems(await resolveItems());
    } catch {
      setReviewItems([
        {
          type: "unknown",
          title: input,
          destination: "Inbox",
          destinationId: "inbox",
          confidence: 0.1,
          reason: "route_request_failed",
        },
      ]);
    }
  }, [input, resolveItems]);

  const updateReviewItem = (
    index: number,
    change: Parameters<typeof editCaptureItem>[1],
  ) => {
    setReviewItems((prev) =>
      prev
        ? prev.map((item, i) =>
            i === index ? editCaptureItem(item, change) : item,
          )
        : prev,
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) void openReview();
      else handleSave();
      return;
    }
    // Alt/Option + 1–4 picks the space. e.code, because Option+digit types a
    // symbol on macOS and e.key would be "¡", "™", …
    if (e.altKey && /^Digit[1-4]$/.test(e.code)) {
      e.preventDefault();
      setDestination("all", DESTINATIONS[Number(e.code.slice(5)) - 1].id);
    }
  };

  const busy = isSaving || savedTo !== null;
  const primaryLabel = (() => {
    if (!previewItems?.length) return "Save";
    const ids = new Set(previewItems.map((i) => i.destinationId));
    return ids.size === 1
      ? `Save to ${destinationMeta(previewItems[0].destinationId).label}`
      : `Save ${previewItems.length} items`;
  })();
  const uncertain =
    previewItems?.length === 1 &&
    primary?.type === "unknown" &&
    overrides.count !== 1;

  return (
    <ModalErrorBoundary
      modalName="Capture Modal"
      onClose={() => setCaptureModalOpen(false)}
    >
      <Sheet
        isOpen={isCaptureModalOpen}
        onClose={() => setCaptureModalOpen(false)}
        title="What's on your mind?"
        footer={
          savedTo ? undefined : reviewItems ? (
            <>
              <Button
                variant="ghost"
                size="panel"
                className="-ml-2.5 md:-ml-4"
                onClick={() => {
                  setReviewItems(null);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                disabled={isSaving}
              >
                Back
              </Button>
              <Button
                size="panel"
                className="!px-6"
                onClick={handleSaveReview}
                disabled={isSaving}
              >
                {isSaving && (
                  <UiIcon
                    size={16}
                    className="shrink-0 animate-spin"
                    icon={Loader2}
                  />
                )}
                {isSaving ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <>
              {speech.supported && !busy ? (
                <button
                  type="button"
                  onClick={toggleSpeech}
                  aria-label={speech.listening ? "Stop listening" : "Speak"}
                  aria-pressed={speech.listening}
                  title={
                    speech.listening
                      ? "Stop listening"
                      : "Speak instead of typing"
                  }
                  className="chip relative max-md:!w-11 max-md:!px-0"
                >
                  {speech.listening && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 animate-ping rounded-full bg-[var(--text-1)] opacity-20 motion-reduce:animate-none"
                    />
                  )}
                  <UiIcon className="relative size-[18px]" icon={Mic} />
                  <span className="relative hidden md:inline">
                    {speech.listening ? "Listening" : "Speak"}
                  </span>
                </button>
              ) : (
                <span />
              )}
              <Button
                variant="ghost"
                size="panel"
                onClick={() => void openReview()}
                disabled={!hasText || busy}
              >
                Review first
              </Button>
              <Button
                size="panel"
                className="!px-5"
                onClick={handleSave}
                disabled={!hasText || busy}
              >
                {isSaving && (
                  <UiIcon
                    size={16}
                    className="shrink-0 animate-spin"
                    icon={Loader2}
                  />
                )}
                {isSaving ? "Saving…" : primaryLabel}
              </Button>
            </>
          )
        }
      >
        <div className="panel-groups">
          {!reviewItems && !savedTo && (
            <div className="capture-line">
              <Understood
                text={input}
                title={
                  previewItems?.length === 1 ? previewItems[0].title : undefined
                }
              />
              <textarea
                ref={inputRef}
                autoFocus
                rows={1}
                inputMode="text"
                enterKeyHint="done"
                autoComplete="off"
                autoCapitalize="sentences"
                autoCorrect="off"
                aria-label="Capture"
                aria-describedby="capture-preview-summary"
                placeholder="A task, a thought, a place"
                value={input}
                // Enter saves, so the line is only ever one line; pasted
                // breaks become spaces.
                onChange={(e) =>
                  handleInputChange(e.target.value.replace(/\s*\n\s*/g, " "))
                }
                disabled={busy}
                onKeyDown={handleKeyDown}
              />
            </div>
          )}

          <p
            id="capture-preview-summary"
            className="sr-only"
            aria-live="polite"
          >
            {!savedTo && previewItems?.length
              ? previewItems.map(describeItem).join(". ")
              : ""}
          </p>

          {/* Body: hint → live preview → review form → saved */}
          <div>
            {savedTo ? (
              <m.div
                key="saved"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.24, ease: EASE_OUT }}
                className="flex items-center gap-3 py-3"
              >
                <m.span
                  initial={{ scale: 0.4 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", stiffness: 520, damping: 28 }}
                  className="flex size-8 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--text-on-accent)]"
                >
                  <UiIcon className="h-4 w-4" strokeWidth={2.5} icon={Check} />
                </m.span>
                <span
                  role="status"
                  className="text-[length:var(--text-body)] font-medium text-[var(--text-1)]"
                >
                  {`Saved to ${savedTo}`}
                </span>
              </m.div>
            ) : reviewItems ? (
              <div className="panel-groups">
                {reviewItems.map((item, index) => (
                  <div key={index} className="space-y-3">
                    <input
                      aria-label="Title"
                      value={item.title}
                      onChange={(e) =>
                        updateReviewItem(index, { title: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          handleSaveReview();
                        }
                      }}
                      className="input !font-medium"
                    />
                    <div className="space-y-3">
                      <DestinationPicker
                        value={item.destinationId}
                        onChange={(id) =>
                          setReviewItems((prev) =>
                            prev
                              ? prev.map((it, i) =>
                                  i === index ? withDestination(it, id) : it,
                                )
                              : prev,
                          )
                        }
                      />
                      {(item.destinationId === "do" ||
                        item.destinationId === "inbox") && (
                        <label className="panel-field panel-field-sm">
                          <UiIcon icon={Calendar} />
                          <span className="sr-only">Due</span>
                          <input
                            type="datetime-local"
                            value={
                              item.deadline
                                ? toLocalISOString(new Date(item.deadline))
                                : ""
                            }
                            onChange={(e) =>
                              updateReviewItem(index, {
                                deadline: e.target.value
                                  ? new Date(e.target.value).toISOString()
                                  : null,
                              })
                            }
                            className="bg-transparent text-[var(--text-1)] [color-scheme:inherit] outline-none"
                          />
                        </label>
                      )}
                      {item.destinationId === "locations" && (
                        <label className="panel-field panel-field-sm">
                          <UiIcon icon={Tag} />
                          <span className="sr-only">Item name</span>
                          <input
                            value={item.item_name || ""}
                            onChange={(e) =>
                              updateReviewItem(index, {
                                item_name: e.target.value,
                              })
                            }
                            placeholder="Item"
                            className="w-28 bg-transparent text-[var(--text-1)] outline-none placeholder:text-[var(--text-decorative)]"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : previewItems?.length ? (
              <div className="panel-groups">
                {previewItems.map((item, index) => (
                  <div key={index} className="space-y-4">
                    <div>
                      <p className="panel-label truncate">
                        {previewItems.length > 1 ? item.title : "It goes to"}
                      </p>
                      <DestinationPicker
                        value={item.destinationId}
                        onChange={(id) => setDestination(index, id)}
                      />
                    </div>
                    <ItemMeta
                      item={item}
                      onChangeDate={() => void openReview()}
                    />
                  </div>
                ))}
                {uncertain && (
                  <p className="text-[length:var(--text-md)] text-[var(--text-2)]">
                    Not sure where this belongs, so it goes to Inbox. Pick a
                    space to change that.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-4 text-[length:var(--text-md)] text-[var(--text-2)]">
                <p>
                  Write it the way you&apos;d say it. Dates, repeats and where
                  you put things are picked up as you type.
                </p>
                <p
                  className="hidden items-center gap-4 text-[length:var(--text-ui)] whitespace-nowrap md:flex"
                  aria-hidden="true"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Kbd>↵</Kbd> save
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Kbd>⇧</Kbd>
                    <Kbd>↵</Kbd> review
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Kbd>{mac ? "⌥" : "Alt"}</Kbd>
                    <Kbd>1–4</Kbd> space
                  </span>
                </p>
              </div>
            )}
          </div>
        </div>
      </Sheet>
    </ModalErrorBoundary>
  );
}
