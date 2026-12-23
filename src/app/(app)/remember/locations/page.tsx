import { Suspense } from "react";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase-server";
import { fetchLocations } from "@/lib/locations";
import { loadRequestClock } from "@/lib/request-clock";
import { LocationsView } from "./LocationsView";
import { RememberLoading } from "./RememberLoading";

/**
 * Not awaited: the page returns at once and the list streams in, so a
 * navigation back to Remember renders from the client cache without waiting
 * on this query. A failure resolves to undefined and the client fetches.
 */
async function loadLocations() {
  try {
    const supabase = await createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    // The (app) layout has already redirected a request without a session.
    if (!session) return undefined;
    return await fetchLocations(supabase, session.user.id, "");
  } catch (err) {
    Sentry.captureException(err);
    return undefined;
  }
}

export default async function LocationsPage() {
  const items = loadLocations();
  const clock = await loadRequestClock();
  return (
    <Suspense fallback={<RememberLoading />}>
      <LocationsView itemsPromise={items} clock={clock} />
    </Suspense>
  );
}
