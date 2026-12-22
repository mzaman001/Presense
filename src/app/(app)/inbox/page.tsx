import { Suspense } from "react";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase-server";
import { fetchInboxItems } from "@/lib/inbox-items";
import { ContextualTip } from "@/components/ui/ContextualTip";
import { InboxSummary } from "./InboxSummary";
import { InboxLoading, InboxView } from "./InboxView";

/**
 * Not awaited: the page returns at once and the items stream in, so a
 * navigation back to Inbox can render from the client cache without waiting
 * on this query. A failure resolves to undefined and the client fetches.
 */
async function loadInbox() {
  try {
    const supabase = await createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    // The (app) layout has already redirected a request without a session.
    if (!session) return undefined;
    return await fetchInboxItems(supabase, session.user.id);
  } catch (err) {
    Sentry.captureException(err);
    return undefined;
  }
}

export default function InboxPage() {
  const items = loadInbox();
  return (
    <>
      <Suspense fallback={<p className="inbox-count" />}>
        <InboxSummary itemsPromise={items} />
      </Suspense>
      {/* Outside the boundaries: it's the page's largest text, and it doesn't
          wait for the thoughts. */}
      <ContextualTip
        id="inbox_space"
        title="Capture now, sort later"
        description="Put anything here without deciding what it is. Later, send each thought to Do, Think or Remember."
      />
      <Suspense fallback={<InboxLoading />}>
        <InboxView itemsPromise={items} />
      </Suspense>
    </>
  );
}
