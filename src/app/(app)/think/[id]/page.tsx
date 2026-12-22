import { Suspense } from "react";
import * as Sentry from "@sentry/nextjs";
import { ThinkLand } from "@/components/ui/ThinkLand";
import { createClient } from "@/lib/supabase-server";
import { loadRequestClock } from "@/lib/request-clock";
import { fetchThread } from "@/lib/think-threads";
import { ThreadBack, ThreadLoading } from "./ThreadLoading";
import { ThreadView } from "./ThreadView";

/** Not awaited, like Think's list. undefined: it failed, the client tries. */
async function loadThread(id: string) {
  try {
    return await fetchThread(await createClient(), id);
  } catch (err) {
    Sentry.captureException(err);
    return undefined;
  }
}

export default async function ThreadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const thread = loadThread(id);
  const clock = await loadRequestClock();
  return (
    <div className="relative">
      <ThinkLand thread />
      <ThreadBack />
      <Suspense fallback={<ThreadLoading />}>
        <ThreadView key={id} id={id} threadPromise={thread} clock={clock} />
      </Suspense>
    </div>
  );
}
