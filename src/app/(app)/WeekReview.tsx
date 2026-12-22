"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useUserId } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/button";
import { Enso } from "@/components/ui/Enso";
import { Icon as UiIcon } from "@/components/ui/Icon";
import { WeekRange, WeekSky } from "@/components/ui/WeekScene";
import { useDashboardRows } from "@/hooks/useDashboardRows";
import { useRealtime } from "@/hooks/useRealtime";
import { weekLabel, weekOf } from "@/lib/calendar-week";
import { categoryInk } from "@/lib/constants";
import { summarizeDashboard } from "@/lib/dashboard";
import type { Clock } from "@/lib/do-buckets";
import { hourIn } from "@/lib/greeting";
import { skyFor } from "@/lib/sky";
import { createClient } from "@/lib/supabase";
import { appendThreadEntry } from "@/lib/think-threads";
import { DAY_NAMES, focusedFor, weekInWords } from "@/lib/week-words";
import {
  addDaysKey,
  dateKeyIn,
  formatShortDate,
  formatWeekday,
  weekdayIndexIn,
} from "@/lib/zoned-date";
import { useAppStore } from "@/store/useAppStore";

const NO_DAYS = [0, 0, 0, 0, 0, 0, 0];

/**
 * This week, looked back on: the calendar's range again, made of what was
 * finished. Reads the rows Home already has.
 */
export function WeekReview({
  clock,
  onClose,
}: {
  clock: Clock;
  onClose: () => void;
}) {
  const userId = useUserId();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const colors = useAppStore((s) => s.userSettings?.do_category_colors);
  const [weeklyReflection, setWeeklyReflection] = useState("");
  const [saving, setSaving] = useState(false);
  const { data: rows } = useDashboardRows();
  useRealtime("items");

  const summary = useMemo(
    () => (rows ? summarizeDashboard(rows, clock) : null),
    [rows, clock],
  );
  const doneTasks = summary?.doneTasks ?? [];
  const dayCounts = summary?.dayCounts ?? NO_DAYS;

  // The button that opened this is gone; the keyboard starts at the title.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const byCategory = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of summary?.doneTasks ?? []) {
      const name = task.category || "other";
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [summary]);
  const inkOf = (category: string) =>
    ({ "--k": categoryInk(category, colors) }) as React.CSSProperties;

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

  const keep = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await saveWeeklyReflection();
    } catch {
      toast.error("Failed to save reflection");
    } finally {
      setSaving(false);
    }
  };

  const week = weekOf(dateKeyIn(new Date(clock.now), clock.timeZone));
  const focusGap = summary
    ? summary.focusMinutesThisWeek - summary.focusMinutesLastWeek
    : 0;

  return (
    <div>
      <div className="week-scene">
        <WeekSky sky={skyFor(hourIn(clock.timeZone, new Date(clock.now)))} />
        <h1
          ref={title}
          tabIndex={-1}
          className="home-title font-heading text-[var(--text-1)] outline-none"
        >
          Your week
        </h1>
        <p className="text-body mt-2 text-[var(--text-2)]">
          {weekLabel(week, true)}
        </p>
        <Button
          variant="ghost"
          onClick={onClose}
          className="mt-2 -ml-3 !h-11 rounded-full px-3 text-[var(--text-2)]"
        >
          <UiIcon size={18} icon={ArrowLeft} />
          Back to Home
        </Button>
        <WeekRange
          sky={skyFor(hourIn(clock.timeZone, new Date(clock.now)))}
          counts={dayCounts}
          today={weekdayIndexIn(new Date(clock.now), clock.timeZone)}
          rise={week[0]}
        />
      </div>
      <ol className="cal-days text-ui text-center text-[var(--text-2)]">
        {DAY_NAMES.map((day, i) => (
          <li key={day} className="py-2">
            <span aria-hidden="true" className="md:hidden">
              {day[0]}
            </span>
            <span aria-hidden="true" className="max-md:hidden">
              {day.slice(0, 3)}
            </span>
            <span className="sr-only">
              {day}: {dayCounts[i]} finished
            </span>
          </li>
        ))}
      </ol>

      {summary && (
        <div className="mt-8 grid gap-10 md:grid-cols-2 md:gap-x-16 lg:gap-x-24">
          <div className="space-y-8">
            <dl className="flex gap-10">
              {[
                [
                  String(doneTasks.length),
                  doneTasks.length === 1 ? "task finished" : "tasks finished",
                ],
                [focusedFor(summary.focusMinutesThisWeek), "focused"],
              ].map(([value, name]) => (
                <div key={name} className="flex flex-col-reverse">
                  <dt className="text-ui text-[var(--text-2)]">{name}</dt>
                  <dd className="font-heading text-[2.25rem] leading-tight text-[var(--text-1)]">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            {byCategory.length > 0 && (
              <div>
                <div aria-hidden="true" className="flex h-3 gap-[3px]">
                  {byCategory.map(([category, n]) => (
                    <i
                      key={category}
                      className="rounded-[4px] bg-[var(--k)]"
                      style={{ ...inkOf(category), flexGrow: n }}
                    />
                  ))}
                </div>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {byCategory.map(([category, n]) => (
                    <li
                      key={category}
                      className="label-chip capitalize"
                      style={inkOf(category)}
                    >
                      <i aria-hidden="true" />
                      {category} {n}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="font-heading max-w-[26ch] text-[1.5rem] leading-[1.4] text-pretty text-[var(--text-1)]">
              {weekInWords(
                doneTasks.length,
                summary.doneTasksLastWeek.length,
                dayCounts,
              )}
              {focusGap !== 0 &&
                ` You focused ${focusedFor(Math.abs(focusGap))} ${focusGap > 0 ? "more" : "less"}.`}
            </p>
          </div>

          <div>
            <label
              htmlFor="week-line"
              className="text-section-title mb-3 block text-[var(--text-1)]"
            >
              A line to remember it by
            </label>
            <textarea
              id="week-line"
              value={weeklyReflection}
              onChange={(e) => setWeeklyReflection(e.target.value)}
              placeholder="What went well? What would you change?"
              rows={3}
              className="input font-heading min-h-28 resize-none !bg-[var(--surface-card)] text-[length:var(--text-body-lg)]"
            />
            <Button
              variant="primary"
              onClick={() => void keep()}
              disabled={!weeklyReflection.trim() || saving}
              className="mt-3 !h-11 !rounded-full"
            >
              Keep it
            </Button>
          </div>

          {doneTasks.length > 0 && (
            <section aria-labelledby="week-done" className="md:col-span-2">
              <h2
                id="week-done"
                className="text-section-title mb-2 text-[var(--text-1)]"
              >
                What you finished
              </h2>
              <ul>
                {doneTasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex min-h-14 items-center gap-3.5 border-b border-[var(--border-subtle)] py-2.5 last:border-b-0"
                  >
                    <Enso
                      size={26}
                      className="shrink-0 text-[var(--text-1)]"
                      dotClassName="text-[var(--accent)]"
                    />
                    <span className="line-clamp-2 min-w-0 flex-1 text-[length:var(--text-body-lg)] text-[var(--text-1)]">
                      {task.title}
                    </span>
                    {task.category && (
                      <span
                        className="label-chip shrink-0 capitalize max-sm:hidden"
                        style={inkOf(task.category)}
                      >
                        <i aria-hidden="true" />
                        {task.category}
                      </span>
                    )}
                    <span className="text-ui w-20 shrink-0 text-right text-[var(--text-2)]">
                      {task.completed_at &&
                        formatWeekday(
                          new Date(task.completed_at),
                          clock.timeZone,
                        )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
