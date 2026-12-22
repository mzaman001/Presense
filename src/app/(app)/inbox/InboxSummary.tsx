"use client";

import { InboxBirds } from "./InboxBirds";
import { useInboxItems, type InboxItemsPromise } from "./useInboxItems";

/** Under the title: how many thoughts there are, and their birds. */
export function InboxSummary({
  itemsPromise,
}: {
  itemsPromise: InboxItemsPromise;
}) {
  const { data: items } = useInboxItems(itemsPromise);
  const count = items?.length;
  return (
    <>
      <InboxBirds ids={(items ?? []).map((item) => item.id)} />
      <p className="inbox-count">
        {count === undefined
          ? null
          : count === 0
            ? "All sorted"
            : `${count} ${count === 1 ? "thought" : "thoughts"} to sort`}
      </p>
    </>
  );
}
