"use client";

import { useState, type ReactNode } from "react";
import { useSessionUser } from "@/components/providers/SessionProvider";
import { hourIn } from "@/lib/greeting";
import { skyFor } from "@/lib/sky";

/**
 * The sky behind Do, for the hour in the user's saved timezone. The zone
 * comes from the session, so the page's layout can draw the scene at once
 * and keep it while the tasks load.
 */
export function DoSky({ children }: { children: ReactNode }) {
  const { timeZone } = useSessionUser();
  const [sky] = useState(() => skyFor(hourIn(timeZone)));
  return (
    <div
      aria-hidden="true"
      className="land"
      data-place="do"
      data-sky={sky}
      // The hour can turn between the server's render and the browser's.
      suppressHydrationWarning
    >
      {children}
    </div>
  );
}
