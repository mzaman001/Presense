"use client";

import React, { useEffect, useState, useRef, useMemo } from "react";
import { useUserId } from "@/components/providers/SessionProvider";
import { useAppStore } from "@/store/useAppStore";
import { useShallow } from "zustand/shallow"; // PERF-14: partial subscription
import { createClient } from "@/lib/supabase";
import {
  Search,
  X,
  Loader2,
  Check,
  Inbox,
  MessageSquare,
  MapPin,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useDebounce } from "use-debounce";
import { useIsPresent } from "framer-motion";
import { cn, ilikeContains } from "@/lib/utils";
import { searchThreads, snippetAround } from "@/lib/think-threads";
import { ModalErrorBoundary } from "@/components/ui/ModalErrorBoundary";
import { Sheet } from "@/components/ui/Sheet";
import { useHaptics } from "@/hooks/useHaptics";
import { Button } from "@/components/ui/button";

interface SearchResult {
  id: string;
  title: string;
  place: keyof typeof PLACES;
  path: string;
  /** The matching text when the match wasn't the title (a Think entry). */
  detail?: string;
}

/** Where a result lives: its icon, its colour and the filter it's under. */
const PLACES = {
  do: { space: "Do", icon: Check, color: "var(--cat-work)", hint: "Task" },
  inbox: {
    space: "Do",
    icon: Inbox,
    color: "var(--cat-errand)",
    hint: "In your inbox",
  },
  think: {
    space: "Think",
    icon: MessageSquare,
    color: "var(--cat-study)",
    hint: "Thread",
  },
  remember: {
    space: "Remember",
    icon: MapPin,
    color: "var(--cat-personal)",
    hint: "Place",
  },
} as const;
const FILTERS = ["All", "Do", "Think", "Remember"] as const;

/** The text with what was searched for picked out. */
function Marked({ text, query }: { text: string; query: string }) {
  const needle = query.trim().toLowerCase();
  const at = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-[3px] bg-[color-mix(in_srgb,var(--k)_22%,transparent)] text-inherit">
        {text.slice(at, at + needle.length)}
      </mark>
      {text.slice(at + needle.length)}
    </>
  );
}

export function SearchModal() {
  const userId = useUserId();
  const { isSearchModalOpen, setSearchModalOpen } = useAppStore(
    useShallow((s) => ({
      isSearchModalOpen: s.isSearchModalOpen,
      setSearchModalOpen: s.setSearchModalOpen,
    })),
  );
  // Still rendered while DynamicModals' AnimatePresence plays its exit.
  const isPresent = useIsPresent();
  const [query, setQuery] = useState("");
  const [debouncedQuery] = useDebounce(query, 300);
  const hasQuery = query.trim().length > 0;
  const isDebouncing = query !== debouncedQuery;
  const canSearch = isSearchModalOpen && !!userId && hasQuery && !isDebouncing;
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const haptics = useHaptics();

  // Mounted only while open, so there is no closed state to reset — just
  // move focus into the field once.
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 100);
    haptics.selection();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const search = useQuery({
    queryKey: ["global-search", userId, debouncedQuery],
    enabled: canSearch,
    staleTime: 0,
    retry: false,
    queryFn: async (): Promise<SearchResult[]> => {
      const q = ilikeContains(debouncedQuery);
      const [tasks, threads, locations] = await Promise.all([
        // Live rows only: trashed and completed ones used to fill the
        // results and lead nowhere.
        supabase
          .from("items")
          .select("id, title, status")
          .eq("user_id", userId)
          .in("status", ["active", "overdue", "inbox"])
          .or(`title.ilike.${q},category.ilike.${q}`)
          .limit(5),
        // Titles and entry text; entries are a jsonb[] a filter can't reach.
        searchThreads(supabase, debouncedQuery).then(
          (data) => ({ data, error: null }),
          (error: unknown) => ({ data: null, error }),
        ),
        supabase
          .from("locations")
          .select("id, item_name, location_text")
          .eq("user_id", userId)
          .is("deleted_at", null)
          .or(`item_name.ilike.${q},location_text.ilike.${q}`)
          .limit(5),
      ]);

      // Surface a failing search instead of silently showing "No results".
      for (const result of [tasks, threads, locations]) {
        if (result.error) throw result.error;
      }

      const combined: SearchResult[] = [
        ...(tasks.data ?? []).map((t) => ({
          id: t.id,
          title: t.title,
          place: t.status === "inbox" ? ("inbox" as const) : ("do" as const),
          // The task itself, not just its page.
          path: t.status === "inbox" ? "/inbox" : `/do?task=${t.id}`,
        })),
        ...(threads.data ?? []).map((t) => ({
          id: t.id,
          title: t.title,
          place: "think" as const,
          path: `/think/${t.id}`,
          detail: t.snippet
            ? snippetAround(t.snippet, debouncedQuery)
            : undefined,
        })),
        ...(locations.data ?? []).map((l) => ({
          id: l.id,
          title: l.item_name,
          detail: l.location_text,
          place: "remember" as const,
          path: "/remember/locations",
        })),
      ];

      return combined;
    },
  });
  const loading =
    isSearchModalOpen &&
    !!userId &&
    hasQuery &&
    (isDebouncing || search.isFetching);
  const hasError = canSearch && search.isError && !loading;
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const found = canSearch && search.isSuccess ? search.data : [];
  const results =
    filter === "All"
      ? found
      : found.filter((r) => PLACES[r.place].space === filter);
  const activeIndex = Math.max(0, Math.min(selectedIndex, results.length - 1));

  if (!isSearchModalOpen && isPresent) return null;

  return (
    <ModalErrorBoundary
      modalName="Search Modal"
      onClose={() => setSearchModalOpen(false)}
    >
      <Sheet
        isOpen={isSearchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        title="Search"
        footer={
          <>
            {/* Keyboard hints mean nothing on a touch screen. */}
            <span className="hidden text-[length:var(--text-body)] text-[var(--text-2)] md:inline">
              Arrow keys to move, Enter to open
            </span>
            <Button
              variant="ghost"
              size="panel"
              className="md:-mr-3"
              onClick={() => setSearchModalOpen(false)}
            >
              Done
            </Button>
          </>
        }
      >
        <div className="panel-groups">
          <div className="panel-field">
            <Search aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              inputMode="search"
              autoComplete="off"
              autoCapitalize="none"
              aria-label="Search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSelectedIndex(
                    Math.max(0, Math.min(activeIndex + 1, results.length - 1)),
                  );
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSelectedIndex(Math.max(activeIndex - 1, 0));
                } else if (e.key === "Enter" && results.length > 0) {
                  e.preventDefault();
                  const selected = results[activeIndex];
                  if (selected) {
                    setSearchModalOpen(false);
                    router.push(selected.path);
                  }
                }
              }}
              placeholder="Search everything..."
            />
            {loading && (
              <span role="status">
                <Loader2
                  aria-hidden="true"
                  className="size-5 animate-spin text-[var(--text-2)]"
                />
                <span className="sr-only">Searching...</span>
              </span>
            )}
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSelectedIndex(0);
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="-mr-3 flex size-11 items-center justify-center rounded-full text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
              >
                <X aria-hidden="true" className="size-[18px]" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Look in"
            className="flex flex-wrap gap-2"
          >
            {FILTERS.map((name) => (
              <button
                key={name}
                type="button"
                className="chip"
                aria-pressed={filter === name}
                onClick={() => {
                  setFilter(name);
                  setSelectedIndex(0);
                  inputRef.current?.focus();
                }}
              >
                {name}
              </button>
            ))}
          </div>

          {/* A steady height, so the panel doesn't jump as you type. */}
          <div className="min-h-[200px]">
            {!hasQuery && (
              <div className="py-8 text-center">
                <h3 className="font-heading text-[length:var(--text-title-xl)] text-[var(--text-1)]">
                  Search your brain
                </h3>
                <p className="mt-1 text-[length:var(--text-md)] text-[var(--text-2)]">
                  Tasks, threads and where you put things.
                </p>
              </div>
            )}

            {hasError && (
              <div
                role="alert"
                className="flex flex-col items-center gap-3 py-8 text-center text-[length:var(--text-md)] text-[var(--text-1)]"
              >
                <p>Could not search. Please try again.</p>
                <button
                  type="button"
                  onClick={() => {
                    void search.refetch();
                  }}
                  className="chip"
                >
                  Retry
                </button>
              </div>
            )}

            {canSearch &&
              search.isSuccess &&
              !loading &&
              results.length === 0 && (
                <div className="py-8 text-center">
                  <h3 className="font-heading text-[length:var(--text-title-xl)] text-[var(--text-1)]">
                    No results
                  </h3>
                  <p className="mt-1 text-[length:var(--text-md)] text-[var(--text-2)]">
                    Nothing {filter === "All" ? "" : `in ${filter} `}matches
                    &ldquo;{query.trim()}&rdquo;.
                  </p>
                </div>
              )}

            {results.length > 0 && (
              <div className="panel-box">
                {results.map((result, i) => {
                  const { icon: PlaceIcon, color, hint } = PLACES[result.place];
                  return (
                    <button
                      key={`${result.place}-${result.id}-${i}`}
                      type="button"
                      onClick={() => {
                        setSearchModalOpen(false);
                        router.push(result.path);
                      }}
                      className={cn(
                        "panel-row !min-h-[66px]",
                        i === activeIndex &&
                          "bg-[color-mix(in_srgb,var(--text-1)_5%,transparent)]",
                      )}
                      style={{ "--k": color } as React.CSSProperties}
                    >
                      <span className="icon-chip">
                        <PlaceIcon aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <b className="truncate">
                          <Marked text={result.title} query={query} />
                        </b>
                        <small className="truncate">
                          <span className={result.detail && "sr-only"}>
                            {hint}
                          </span>
                          {result.detail && (
                            <>
                              {" "}
                              <Marked text={result.detail} query={query} />
                            </>
                          )}
                        </small>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Sheet>
    </ModalErrorBoundary>
  );
}
