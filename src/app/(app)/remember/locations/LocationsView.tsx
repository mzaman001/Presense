"use client";

import { use, useMemo, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useUserId } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon as UiIcon } from "@/components/ui/Icon";
import { useAccountClock } from "@/hooks/useAccountClock";
import { useRealtime } from "@/hooks/useRealtime";
import type { Clock } from "@/lib/do-buckets";
import { friendlyError } from "@/lib/friendly-error";
import { moveItemToTrashPatch, restoreItemPatch } from "@/lib/item-lifecycle";
import {
  fetchLocations,
  locationsQueryKey,
  type LocationItem,
} from "@/lib/locations";
import { isOldSighting, seenWords } from "@/lib/seen-words";
import { createClient } from "@/lib/supabase";
import { thingLook } from "@/lib/thing-icons";
import { RememberLoading } from "./RememberLoading";

// Starts closed but carries zod and react-hook-form; loaded as its own chunk
// after hydration so Remember's initial JavaScript excludes them.
const LocationAddPanel = dynamic(
  () =>
    import("@/components/features/LocationAddPanel").then((m) => ({
      default: m.LocationAddPanel,
    })),
  { ssr: false, loading: () => null },
);

function Thing({
  item,
  clock,
  onEdit,
  onStillThere,
  onTrash,
}: {
  item: LocationItem;
  clock: Required<Clock>;
  onEdit: () => void;
  onStillThere: () => void;
  onTrash: () => void;
}) {
  const { icon: Icon, color } = thingLook(item.item_name);
  return (
    <li className="remember-item group">
      <span
        aria-hidden="true"
        className="icon-chip"
        style={{ "--k": color } as CSSProperties}
      >
        <Icon />
      </span>
      <div className="remember-text">
        <h2 className="remember-name">
          <button
            type="button"
            aria-label={`Edit ${item.item_name}`}
            onClick={onEdit}
          >
            {item.item_name}
          </button>
        </h2>
        <p className="remember-where">
          <MapPin aria-hidden="true" />
          {item.location_text}
        </p>
        <p className="remember-seen">{seenWords(item.updated_at, clock)}</p>
      </div>
      <div className="remember-acts">
        {/* On a phone it's inside the panel the row opens. */}
        <button
          type="button"
          onClick={onTrash}
          aria-label={`Move ${item.item_name} to trash`}
          className="row-actions hidden size-11 items-center justify-center rounded-full text-[var(--text-2)] hover:bg-[var(--status-danger-dim)] hover:text-[var(--status-danger)] focus-visible:opacity-100 md:flex"
        >
          <Trash2 aria-hidden="true" className="size-[18px]" />
        </button>
        {isOldSighting(item.updated_at, clock) && (
          <button
            type="button"
            className="chip"
            aria-label={`Still there? ${item.item_name}`}
            onClick={onStillThere}
          >
            Still there?
          </button>
        )}
      </div>
    </li>
  );
}

export function LocationsView({
  itemsPromise,
  clock: serverClock,
}: {
  /** The unfiltered list, streamed by the server page; undefined if that failed. */
  itemsPromise: Promise<LocationItem[] | undefined>;
  /** The saved timezone and request time the server drew the list with. */
  clock: Required<Clock>;
}) {
  const userId = useUserId();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const clock = useAccountClock(serverClock);
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<LocationItem | null>(null);
  const term = search.trim();

  // A cached list renders at once; only a cold, unfiltered load reads the
  // server's stream. Searches always query from the client.
  const serverItems =
    !term && !queryClient.getQueryData(locationsQueryKey(""))
      ? use(itemsPromise)
      : undefined;
  const {
    data: items = [],
    isPending,
    isError,
    isPlaceholderData,
    refetch,
  } = useQuery({
    // The search term is part of the key, so results are cached per term and
    // typing back to a previous query is instant instead of a refetch.
    queryKey: locationsQueryKey(search),
    queryFn: () => fetchLocations(supabase, userId, search),
    initialData: serverItems,
    placeholderData: (previous) => previous,
  });
  // ["locations", …] is invalidated by useRealtime("locations") itself.
  useRealtime("locations");

  const patchItems = (update: (items: LocationItem[]) => LocationItem[]) =>
    queryClient.setQueryData<LocationItem[]>(
      locationsQueryKey(search),
      (current) => (current ? update(current) : current),
    );
  /** Every search's copy of the list, after something changed in it. */
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["locations"] });

  const stillThere = async (item: LocationItem) => {
    const updated_at = new Date().toISOString();
    const mark = (at: string | null) =>
      patchItems((current) =>
        current.map((i) => (i.id === item.id ? { ...i, updated_at: at } : i)),
      );
    mark(updated_at);
    const { error } = await supabase
      .from("locations")
      .update({ updated_at })
      .eq("id", item.id)
      .eq("user_id", userId);
    if (error) {
      mark(item.updated_at);
      toast.error("Couldn't save that", { description: friendlyError(error) });
      return;
    }
    toast.success(`${item.item_name}: still there`);
  };

  const restore = async (item: LocationItem) => {
    const { error } = await supabase
      .from("locations")
      .update(restoreItemPatch())
      .eq("id", item.id)
      .eq("user_id", userId);
    if (error)
      toast.error("Couldn't bring it back", {
        description: friendlyError(error),
      });
    refresh();
  };

  const moveToTrash = async (item: LocationItem) => {
    patchItems((current) => current.filter((i) => i.id !== item.id));
    const { error } = await supabase
      .from("locations")
      .update(moveItemToTrashPatch())
      .eq("id", item.id)
      .eq("user_id", userId);
    if (error) {
      toast.error("Couldn't move it to the trash", {
        description: friendlyError(error),
      });
      refresh();
      return;
    }
    toast.success("Moved to trash", {
      action: { label: "Undo", onClick: () => void restore(item) },
    });
  };

  const nothingYet = !isPending && !isError && items.length === 0 && !term;

  return (
    <>
      {isPending ? (
        <RememberLoading />
      ) : isError && items.length === 0 ? (
        <EmptyState
          className="mt-4"
          heading="h2"
          icon={MapPin}
          title="Couldn't load your things"
          description="They're safe. Check your connection and try again."
          action={
            <Button variant="secondary" onClick={() => void refetch()}>
              Try again
            </Button>
          }
        />
      ) : nothingYet ? (
        <EmptyState
          className="mt-4"
          heading="h2"
          icon={MapPin}
          title="Nothing to remember yet"
          description="Note where you put something, and let Presense hold onto it for you."
          pointer={
            <Link
              href="/trash?filter=location"
              className="inline-flex min-h-11 items-center gap-1.5 text-[var(--text-2)] underline underline-offset-4 hover:text-[var(--accent-text)]"
            >
              <UiIcon className="size-3.5" icon={Trash2} />
              Looking for something you deleted?
            </Link>
          }
          action={
            <Button
              variant="primary"
              onClick={() => setShowAdd(true)}
              className="!h-11 !rounded-full"
            >
              <UiIcon className="size-[18px]" icon={Plus} /> Log item
            </Button>
          }
        />
      ) : (
        <>
          <div className="remember-bar">
            <label className="remember-search">
              <Search aria-hidden="true" />
              <input
                type="search"
                aria-label="Search your things"
                placeholder="What are you looking for?"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <Button
              variant="primary"
              aria-label="Log item"
              onClick={() => setShowAdd(true)}
              className="!h-11 !rounded-full max-md:!w-11 max-md:!px-0"
            >
              <UiIcon className="size-[18px]" icon={Plus} />
              <span className="hidden md:inline">Log item</span>
            </Button>
          </div>
          {items.length > 0 ? (
            <ul className="remember-list">
              {items.map((item) => (
                <Thing
                  key={item.id}
                  item={item}
                  clock={clock}
                  onEdit={() => setEditing(item)}
                  onStillThere={() => void stillThere(item)}
                  onTrash={() => void moveToTrash(item)}
                />
              ))}
            </ul>
          ) : (
            !isPlaceholderData && (
              <div role="status" className="remember-none">
                <p>“{term}” isn’t here yet.</p>
                <button
                  type="button"
                  className="chip"
                  onClick={() => setShowAdd(true)}
                >
                  <Plus aria-hidden="true" className="size-[18px]" />
                  Log “{term}”
                </button>
              </div>
            )
          )}
        </>
      )}
      <LocationAddPanel
        isOpen={showAdd || editing !== null}
        onClose={() => {
          setShowAdd(false);
          setEditing(null);
        }}
        onLocationAdded={refresh}
        itemToEdit={editing}
        initialName={items.length === 0 ? term : ""}
      />
    </>
  );
}
