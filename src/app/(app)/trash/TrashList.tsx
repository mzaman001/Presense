"use client";

import { use, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  MapPin,
  MessageSquare,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useUserId } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAccountClock } from "@/hooks/useAccountClock";
import type { Clock } from "@/lib/do-buckets";
// INFRA-19: status writes on entity tables go through item-lifecycle.ts
import { moveItemToTrashPatch, restoreItemPatch } from "@/lib/item-lifecycle";
import { createClient } from "@/lib/supabase";
import {
  deletedWords,
  fetchTrash,
  trashQueryKey,
  type TrashEntry,
  type TrashType,
} from "@/lib/trash";
import { TrashLoading } from "./TrashLoading";

/** Postgres unique_violation: a copy of a repeating task is already active. */
const UNIQUE_VIOLATION = "23505";

const LOOKS: Record<
  TrashType,
  { icon: LucideIcon; color: string; many: string }
> = {
  item: { icon: Check, color: "var(--cat-work)", many: "tasks" },
  thread: { icon: MessageSquare, color: "var(--cat-study)", many: "threads" },
  location: { icon: MapPin, color: "var(--cat-personal)", many: "items" },
};

function Entry({
  entry,
  clock,
  onRestore,
  onDelete,
}: {
  entry: TrashEntry;
  clock: Required<Clock>;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const { icon: Icon, color } = LOOKS[entry.type];
  return (
    <li className="trash-item">
      <span
        aria-hidden="true"
        className="icon-chip"
        style={{ "--k": color } as CSSProperties}
      >
        <Icon />
      </span>
      <div className="trash-text">
        <h2 className="trash-name font-heading">{entry.label}</h2>
        <p className="trash-when">
          {entry.typeLabel}
          {entry.deletedAt &&
            `, deleted ${deletedWords(entry.deletedAt, clock)}`}
        </p>
      </div>
      <div className="trash-acts">
        <button
          type="button"
          className="chip"
          aria-label={`Bring back ${entry.label}`}
          onClick={onRestore}
        >
          Bring back
        </button>
        <button
          type="button"
          className="trash-forever"
          aria-label={`Delete forever: ${entry.label}`}
          onClick={onDelete}
        >
          Delete forever
        </button>
      </div>
    </li>
  );
}

export function TrashList({
  filterType,
  entriesPromise,
  clock: serverClock,
}: {
  filterType: TrashType | null;
  /** Streamed by the server page; undefined when that fetch failed. */
  entriesPromise: Promise<TrashEntry[] | undefined>;
  /** The saved timezone and request time the server drew the list with. */
  clock: Required<Clock>;
}) {
  const userId = useUserId();
  const clock = useAccountClock(serverClock);
  const queryClient = useQueryClient();
  const supabase = useMemo(() => createClient(), []);
  const queryKey = trashQueryKey(filterType);
  // A cached list renders at once; only a cold load reads the stream.
  const serverEntries = queryClient.getQueryData(queryKey)
    ? undefined
    : use(entriesPromise);

  // Kept while the dialog closes, so its words don't change on the way out.
  const [deleting, setDeleting] = useState<TrashEntry | null>(null);
  const [asking, setAsking] = useState(false);

  const {
    data: items = [],
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: () => fetchTrash(supabase, userId, filterType),
    initialData: serverEntries,
  });

  /** The trash, and the page a thing went back to: its cached list is old. */
  const refresh = () => queryClient.invalidateQueries();

  const undoRestore = async (entry: TrashEntry) => {
    const { error } = await supabase
      .from(entry.table)
      .update(moveItemToTrashPatch())
      .eq("id", entry.id);
    if (error)
      toast.error("Couldn't undo that", { description: "Please try again." });
    void refresh();
  };

  const handleRestore = async (entry: TrashEntry) => {
    // Gone from the list at once; the refetch puts it back if the save fails.
    queryClient.setQueryData<TrashEntry[]>(queryKey, (current) =>
      current?.filter((e) => e.id !== entry.id),
    );
    try {
      const { error } = await supabase
        .from(entry.table)
        .update(restoreItemPatch())
        .eq("id", entry.id);
      if (error) throw error;
      toast.success(`${entry.typeLabel} brought back`, {
        action: { label: "Undo", onClick: () => void undoRestore(entry) },
      });
    } catch (err: unknown) {
      // Plain words, not database text (Supabase errors aren't Error objects,
      // so this used to read "Unknown error" or a constraint name).
      toast.error("Couldn't bring it back", {
        description:
          (err as { code?: string } | null)?.code === UNIQUE_VIOLATION
            ? "This repeating task is already on your list."
            : "Please try again.",
      });
    }
    void refresh();
  };

  const handlePermanentDelete = async () => {
    if (!deleting) return;
    try {
      const { error } = await supabase
        .from(deleting.table)
        .delete()
        .eq("id", deleting.id);
      if (error) throw error;
      await refresh();
      toast.success("Permanently deleted");
    } catch {
      toast.error("Couldn't delete it", { description: "Please try again." });
    } finally {
      setAsking(false);
    }
  };

  const many = filterType && LOOKS[filterType].many;

  return (
    <>
      {many && (
        <p className="trash-only">
          Only {many}
          <Link
            href="/trash"
            className="think-quiet underline underline-offset-4"
          >
            Show everything
          </Link>
        </p>
      )}
      {isPending ? (
        <TrashLoading />
      ) : isError && items.length === 0 ? (
        /* A failed query used to render as "Trash is empty", which quietly
           told the user their deleted items were gone. Say what happened
           and offer a retry instead. */
        <EmptyState
          heading="h2"
          icon={Trash2}
          title="Couldn't load your trash"
          description="Nothing is lost. Check your connection and try again."
          action={
            <Button variant="secondary" onClick={() => void refetch()}>
              Try again
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          heading="h2"
          icon={Trash2}
          title={many ? `No ${many} in the trash` : "Nothing in the trash"}
          description="What you delete waits here for 30 days, so nothing is lost by accident."
        />
      ) : (
        <ul className="trash-list">
          {items.map((entry) => (
            <Entry
              key={`${entry.type}-${entry.id}`}
              entry={entry}
              clock={clock}
              onRestore={() => void handleRestore(entry)}
              onDelete={() => {
                setDeleting(entry);
                setAsking(true);
              }}
            />
          ))}
        </ul>
      )}

      <ConfirmModal
        isOpen={asking}
        onClose={() => setAsking(false)}
        onConfirm={handlePermanentDelete}
        title="Delete forever?"
        description={`“${deleting?.label ?? ""}” will be gone for good. This can't be undone.`}
        confirmLabel="Delete forever"
        confirmDestructive
      />
    </>
  );
}
