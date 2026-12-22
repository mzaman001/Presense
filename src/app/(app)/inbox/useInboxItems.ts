"use client";

import { use, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useUserId } from "@/components/providers/SessionProvider";
import { fetchInboxItems, type InboxItem } from "@/lib/inbox-items";
import { createClient } from "@/lib/supabase";

/** Streamed by the server page; undefined when that fetch failed. */
export type InboxItemsPromise = Promise<InboxItem[] | undefined>;

/** The unsorted thoughts, shared by the scene and the list. */
export function useInboxItems(itemsPromise: InboxItemsPromise) {
  const userId = useUserId();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  // A cached list renders at once; only a cold load reads the stream.
  const serverItems = queryClient.getQueryData(["inbox-tasks"])
    ? undefined
    : use(itemsPromise);
  return useQuery({
    queryKey: ["inbox-tasks"],
    queryFn: () => fetchInboxItems(supabase, userId),
    initialData: serverItems,
  });
}
