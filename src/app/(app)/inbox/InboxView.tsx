"use client";

import { useMemo, type CSSProperties, type Ref } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AnimatePresence,
  animate,
  m,
  useMotionValue,
  useTransform,
  type PanInfo,
} from "framer-motion";
import { Brain, Check, MessageSquare, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useUserId } from "@/components/providers/SessionProvider";
import { EmptyState } from "@/components/ui/EmptyState";
import { Enso } from "@/components/ui/Enso";
import { Icon as UiIcon } from "@/components/ui/Icon";
import { useRealtime } from "@/hooks/useRealtime";
import { friendlyError } from "@/lib/friendly-error";
import type { InboxItem } from "@/lib/inbox-items";
import { routeInboxItem, type InboxSpace } from "@/lib/inbox-route";
// INFRA-19: all status writes on entity tables go through item-lifecycle.ts
import { moveItemToTrashPatch, restoreItemPatch } from "@/lib/item-lifecycle";
import { createClient } from "@/lib/supabase";
import { swipeDirection } from "@/lib/swipe";
import { useInboxItems, type InboxItemsPromise } from "./useInboxItems";

const SPACES: {
  id: InboxSpace;
  label: string;
  icon: typeof Check;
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
    id: "remember",
    label: "Remember",
    icon: Brain,
    color: "var(--cat-personal)",
  },
];

/**
 * A row is about to leave. If it was sorted from the keyboard, put the focus
 * on the same button of the next one, so sorting on is one more key press.
 */
function focusNext(button: HTMLElement) {
  const row = button.closest("li");
  const next = row?.nextElementSibling ?? row?.previousElementSibling;
  next?.querySelector<HTMLElement>(`[data-to="${button.dataset.to}"]`)?.focus();
}

function InboxRow({
  item,
  onSend,
  onTrash,
  ref,
}: {
  item: InboxItem;
  onSend: (id: string, space: InboxSpace) => void;
  onTrash: (id: string) => void;
  /** AnimatePresence measures the row it takes out. */
  ref?: Ref<HTMLLIElement>;
}) {
  const dragX = useMotionValue(0);
  const trashOpacity = useTransform(dragX, [0, -80], [0, 1]);

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    if (swipeDirection(info.offset.x, info.velocity.x) === "left") {
      onTrash(item.id);
    } else {
      animate(dragX, 0, { type: "spring", stiffness: 400, damping: 40 });
    }
  };

  return (
    <m.li
      ref={ref}
      layout="position"
      className="inbox-row"
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }}
      transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
    >
      {/* Swipe left on a phone: the trash is underneath. */}
      <m.div
        aria-hidden="true"
        className="inbox-row-under"
        style={{ opacity: trashOpacity }}
      >
        <UiIcon className="size-5" icon={Trash2} />
      </m.div>
      <m.div
        drag="x"
        dragConstraints={{ left: -100, right: 0 }}
        dragElastic={{ left: 0.15, right: 0 }}
        onDragEnd={handleDragEnd}
        style={{ x: dragX }}
        className="inbox-row-face"
      >
        <p className="inbox-thought font-heading">{item.title}</p>
        <div className="inbox-row-to">
          {SPACES.map(({ id, label, icon, color }) => (
            <button
              key={id}
              type="button"
              data-to={id}
              className="chip chip-k chip-sm tap-target"
              style={{ "--k": color } as CSSProperties}
              aria-label={`${label}: ${item.title}`}
              onClick={(e) => {
                if (e.detail === 0) focusNext(e.currentTarget);
                onSend(item.id, id);
              }}
            >
              <UiIcon className="size-4" icon={icon} />
              {label}
            </button>
          ))}
          <button
            type="button"
            data-to="trash"
            className="inbox-trash tap-target"
            aria-label={`Move to trash: ${item.title}`}
            onClick={(e) => {
              if (e.detail === 0) focusNext(e.currentTarget);
              onTrash(item.id);
            }}
          >
            <UiIcon className="size-[18px]" icon={Trash2} />
          </button>
        </div>
      </m.div>
    </m.li>
  );
}

export function InboxView({
  itemsPromise,
}: {
  itemsPromise: InboxItemsPromise;
}) {
  const userId = useUserId();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const {
    data: inboxItems = [],
    isLoading: loading,
    refetch,
  } = useInboxItems(itemsPromise);

  // ["inbox-tasks"] is invalidated by useRealtime("items") itself.
  useRealtime("items");

  /**
   * Takes a thought off the list and returns it with a way to put it back.
   * Reads the cache, not the render: a row on its way out can still be
   * tapped, and must not be sorted twice.
   */
  const take = (id: string) => {
    const before = queryClient.getQueryData<InboxItem[]>(["inbox-tasks"]) ?? [];
    const index = before.findIndex((i) => i.id === id);
    if (index < 0) return null;
    const item = before[index];
    const set = (update: (old: InboxItem[]) => InboxItem[]) =>
      queryClient.setQueryData<InboxItem[]>(["inbox-tasks"], (old) =>
        update((old ?? []).filter((i) => i.id !== id)),
      );
    // The number on the nav's Inbox icon goes with it.
    const addToBadge = (n: number) =>
      queryClient.setQueryData<number>(
        ["inbox-tasks", "count", userId],
        (old) => (old === undefined ? old : Math.max(0, old + n)),
      );
    set((rest) => rest);
    addToBadge(-1);
    return {
      item,
      putBack: () => {
        set((rest) => rest.toSpliced(index, 0, item));
        addToBadge(1);
      },
    };
  };

  const send = async (id: string, space: InboxSpace) => {
    const taken = take(id);
    if (!taken) return;
    const { label } = SPACES.find((s) => s.id === space)!;
    try {
      // Do: the item becomes a task. Think / Remember: a thread or
      // location is made from it and the inbox row removed (inbox-route).
      const undo = await routeInboxItem(supabase, taken.item, space);
      toast.success(`Moved to ${label}`, {
        duration: 5000,
        action: {
          label: "Undo",
          onClick: async () => {
            try {
              await undo();
              taken.putBack();
              toast.success("Back in your inbox");
            } catch {
              toast.error("Couldn't undo that");
              refetch();
            }
          },
        },
      });
    } catch (err) {
      taken.putBack();
      toast.error(`Couldn't move it to ${label}`, {
        description: friendlyError(err),
      });
    }
  };

  const trash = async (id: string) => {
    const taken = take(id);
    if (!taken) return;
    const { error } = await supabase
      .from("items")
      .update(moveItemToTrashPatch())
      .eq("id", id);
    if (error) {
      taken.putBack();
      toast.error("Couldn't move it to trash", {
        description: friendlyError(error),
      });
      return;
    }
    toast.success("Moved to trash", {
      duration: 5000,
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: undoError } = await supabase
            .from("items")
            .update(restoreItemPatch("inbox"))
            .eq("id", id);
          if (undoError) {
            toast.error("Couldn't undo that", {
              description: friendlyError(undoError),
            });
            refetch();
            return;
          }
          taken.putBack();
          toast.success("Back in your inbox");
        },
      },
    });
  };

  if (loading) return <InboxLoading />;
  if (inboxItems.length === 0)
    return (
      <EmptyState
        mark={
          <Enso
            size={120}
            draw
            className="text-[var(--text-1)]"
            dotClassName="text-[var(--accent)]"
          />
        }
        heading="h2"
        title="Nothing on the wire"
        description="Everything you captured has a place."
        className="border-transparent"
      />
    );
  return (
    <ul className="inbox-list">
      <AnimatePresence initial={false} mode="popLayout">
        {inboxItems.map((item) => (
          <InboxRow key={item.id} item={item} onSend={send} onTrash={trash} />
        ))}
      </AnimatePresence>
    </ul>
  );
}

/** Under the scene while the thoughts are on their way. */
export function InboxLoading() {
  return (
    <div
      role="status"
      aria-label="Loading your inbox"
      className="flex justify-center py-16 text-[var(--text-3)]"
    >
      <Enso size={32} spin />
    </div>
  );
}
