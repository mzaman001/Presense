"use client";

import { useState, type ReactNode } from "react";
import { useSessionUser } from "@/components/providers/SessionProvider";
import { hourIn } from "@/lib/greeting";
import { skyFor } from "@/lib/sky";

/**
 * The sky behind a space's title, for the hour in the user's saved timezone.
 * The zone comes from the session, so the page's layout can draw the scene
 * at once and keep it while the rows load.
 */
export function PageSky({
  place,
  children,
}: {
  place:
    "do" | "inbox" | "think" | "thread" | "remember" | "settings" | "trash";
  children: ReactNode;
}) {
  const { timeZone } = useSessionUser();
  const [sky] = useState(() => skyFor(hourIn(timeZone)));
  return (
    <div
      aria-hidden="true"
      className="land"
      data-place={place}
      data-sky={sky}
      // The hour can turn between the server's render and the browser's.
      suppressHydrationWarning
    >
      {children}
    </div>
  );
}
