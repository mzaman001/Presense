"use client";

import {
  useMemo,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar, Check, MessageCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import { useUserId } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/button";
import { Icon as UiIcon } from "@/components/ui/Icon";
import { categoryInk, PRIORITIES } from "@/lib/constants";
import type { Clock } from "@/lib/do-buckets";
import { friendlyError } from "@/lib/friendly-error";
import { newTaskInsert } from "@/lib/item-lifecycle";
import { createClient } from "@/lib/supabase";
import {
  cardTitle,
  closeTo,
  countThoughts,
  tasksIn,
  thoughtsIn,
} from "@/lib/think-desk";
import {
  appendThreadEntry,
  fetchThreads,
  threadsQueryKey,
  type Thread,
  type ThreadEntry,
} from "@/lib/think-threads";
import { threadInk } from "@/lib/thread-colors";
import { dayName } from "@/lib/think-desk";
import { useAppStore } from "@/store/useAppStore";

/** What a thread led to, and the other threads it's near. */
export function ThreadAside({
  thread,
  clock,
  onEntries,
}: {
  thread: Thread;
  clock: Clock;
  onEntries: (entries: ThreadEntry[]) => void;
}) {
  const userId = useUserId();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const setPrefetchedThread = useAppStore((s) => s.setPrefetchedThread);
  const categoryColors = useAppStore((s) => s.userSettings.do_category_colors);
  const [title, setTitle] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const taskIds = tasksIn(thread).map((entry) => entry.task_id);
  const { data: tasks = [] } = useQuery({
    queryKey: ["thread-tasks", thread.id, taskIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("items")
        .select("id, title, status, deadline, category, priority")
        .in("id", taskIds)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
    enabled: taskIds.length > 0,
    // It may have been finished on Do a moment ago.
    staleTime: 0,
  });
  const { data: others = [] } = useQuery({
    queryKey: threadsQueryKey("active"),
    queryFn: () => fetchThreads(supabase, userId, "active"),
  });
  const near = closeTo(thread, others);

  const addTask = async (event: FormEvent) => {
    event.preventDefault();
    const text = title?.trim();
    if (!text || saving) return;
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from("items")
        .insert(newTaskInsert({ user_id: userId, title: text, priority: 4 }))
        .select("id")
        .single();
      if (error) throw error;
      setTitle(null);
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      try {
        onEntries(
          await appendThreadEntry(supabase, thread.id, {
            text,
            created_at: new Date().toISOString(),
            task_id: data.id,
          }),
        );
        toast.success("Added to Do");
      } catch {
        toast.warning("Added to Do, but not linked here", {
          description: "The task itself is safe on your list.",
        });
      }
    } catch (error) {
      toast.error("Couldn't add the task", {
        description: friendlyError(error),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside className="thread-aside" aria-label="Around this thread">
      <section>
        <h2 className="thread-aside-title">Grown from this</h2>
        {tasks.length > 0 && (
          <ul className="thread-box">
            {tasks.map((task) => {
              const done = task.status === "done";
              const ring =
                PRIORITIES.find((p) => p.value === task.priority) ??
                PRIORITIES[3];
              const body: ReactNode = (
                <>
                  <span
                    aria-hidden="true"
                    className="thread-task-ring"
                    data-done={done || undefined}
                    style={{ "--k": ring.color } as CSSProperties}
                  >
                    {done && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="thread-row-name">{task.title}</span>
                    <span className="thread-row-meta">
                      {done ? (
                        "Done"
                      ) : task.deadline ? (
                        <>
                          <Calendar aria-hidden="true" className="size-3.5" />
                          {dayName(task.deadline, clock.now, clock.timeZone)}
                        </>
                      ) : (
                        "No date yet"
                      )}
                      {task.category && task.category !== "other" && (
                        <span
                          style={{
                            color: categoryInk(task.category, categoryColors),
                          }}
                          className="capitalize"
                        >
                          {task.category}
                        </span>
                      )}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={task.id}>
                  {/* A finished task has left the Do list, so there's
                      nothing there to open. */}
                  {done ? (
                    <div className="thread-row">{body}</div>
                  ) : (
                    <Link
                      href={
                        task.status === "inbox"
                          ? "/inbox"
                          : `/do?task=${task.id}`
                      }
                      className="thread-row"
                    >
                      {body}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {title === null ? (
          <button
            type="button"
            onClick={() => setTitle(cardTitle(thread))}
            className="thread-grow"
          >
            <UiIcon className="size-[18px]" icon={Plus} />
            {tasks.length > 0 ? "Another task" : "Turn it into a task"}
          </button>
        ) : (
          <form onSubmit={addTask} className="thread-task-form">
            <label htmlFor="thread-task" className="field-label">
              What would you do about it?
            </label>
            <input
              id="thread-task"
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setTitle(null);
              }}
              autoComplete="off"
              className="input"
            />
            <div className="mt-2 flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => setTitle(null)}
                className="think-quiet px-3"
              >
                Cancel
              </button>
              <Button
                type="submit"
                variant="primary"
                disabled={!title.trim() || saving}
                className="!h-11 !rounded-full"
              >
                {saving ? "Adding…" : "Add to Do"}
              </Button>
            </div>
          </form>
        )}
      </section>

      {near.length > 0 && (
        <section>
          <h2 className="thread-aside-title">Close to this</h2>
          <ul className="thread-box">
            {near.map((other) => (
              <li key={other.id}>
                <Link
                  href={`/think/${other.id}`}
                  onClick={() => setPrefetchedThread(other.id, other)}
                  className="thread-row"
                >
                  <span
                    aria-hidden="true"
                    className="thread-row-icon"
                    style={
                      { "--k": threadInk(other.color_accent) } as CSSProperties
                    }
                  >
                    <MessageCircle className="size-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="thread-row-name">{cardTitle(other)}</span>
                    <span className="thread-row-meta">
                      {countThoughts(thoughtsIn(other).length)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
