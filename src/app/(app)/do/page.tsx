import { Suspense } from "react";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase-server";
import { fetchActiveTasks, fetchDoneTimes } from "@/lib/do-tasks";
import { loadRequestClock } from "@/lib/request-clock";
import { DoSkeleton } from "./DoSkeleton";
import { DoView } from "./DoView";

/**
 * Not awaited: the page returns at once and the rows stream in, so a
 * navigation back to Do can render from the client cache without waiting on
 * these queries. A failure resolves to null and the client fetches instead.
 */
async function load<T>(
  fetcher: (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string,
  ) => Promise<T>,
): Promise<T | null> {
  try {
    const supabase = await createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    // The (app) layout has already redirected a request without a session.
    if (!session) return null;
    return await fetcher(supabase, session.user.id);
  } catch (err) {
    Sentry.captureException(err);
    return null;
  }
}

export default async function DoPage() {
  const clock = await loadRequestClock();
  return (
    <Suspense fallback={<DoSkeleton />}>
      <DoView
        tasksPromise={load(fetchActiveTasks)}
        donePromise={load(fetchDoneTimes)}
        clock={clock}
      />
    </Suspense>
  );
}
