import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "@/store/useAppStore";
import { useLiveClock } from "@/lib/display-clock";
import type { Clock } from "@/lib/do-buckets";
import { deviceTimeZone } from "@/lib/zoned-date";

/**
 * The clock for a page drawn on the server in the saved timezone. The
 * browser's first render reuses the server's, so hydration matches, then it
 * follows the device (or the chosen zone when automatic timezone is off).
 */
export function useAccountClock(serverClock: Required<Clock>) {
  const { savedZone, automatic } = useAppStore(
    useShallow((s) => ({
      savedZone: s.userSettings.timezone,
      automatic: s.userSettings.timezone_auto !== false,
    })),
  );
  return useLiveClock(serverClock, () =>
    automatic || !savedZone ? deviceTimeZone() : savedZone,
  );
}
