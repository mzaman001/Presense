import { createClient } from "@/lib/supabase-server";
import { getUserSettings } from "@/lib/user-settings-server";
import { isValidTimeZone } from "@/lib/zoned-date";

/**
 * The timezone and moment a page is drawn for. The settings row is the
 * layout's, cached for the request, so this costs no extra query. With
 * automatic timezone on (the default) it already matches the device.
 */
export async function loadRequestClock() {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const settings = session ? await getUserSettings(session.user.id) : null;
  const zone = settings?.timezone;
  return {
    timeZone: zone && isValidTimeZone(zone) ? zone : "UTC",
    now: Date.now(),
  };
}
