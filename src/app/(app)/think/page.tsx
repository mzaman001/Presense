import { Suspense } from "react";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase-server";
import { loadRequestClock } from "@/lib/request-clock";
import { fetchThreads } from "@/lib/think-threads";
import { ContextualTip } from "@/components/ui/ContextualTip";
import { ThinkHeader, ThinkLoading } from "./ThinkHeader";
import { ThinkView } from "./ThinkView";

/**
 * Not awaited: the page returns at once and the Active threads stream in, so
 * a navigation back to Think renders from the client cache without waiting
 * on this query. A failure resolves to undefined and the client fetches.
 */
async function loadActiveThreads() {
  try {
    const supabase = await createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    // The (app) layout has already redirected a request without a session.
    if (!session) return undefined;
    return await fetchThreads(supabase, session.user.id, "active");
  } catch (err) {
    Sentry.captureException(err);
    return undefined;
  }
}

export default async function ThinkPage() {
  const threads = loadActiveThreads();
  const clock = await loadRequestClock();
  return (
    <div className="relative">
      <ThinkHeader />
      {/* Outside the boundary: it's the page's largest text, and it doesn't
          wait for the threads. */}
      <ContextualTip
        id="think_space"
        title="Threads for ongoing ideas"
        description="Keep ideas and journals in threads. Old ones resurface when they're worth another look."
      />
      <Suspense fallback={<ThinkLoading />}>
        <ThinkView threadsPromise={threads} clock={clock} />
      </Suspense>
    </div>
  );
}
