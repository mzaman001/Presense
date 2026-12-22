import { useQuery } from "@tanstack/react-query";
import { useUserId } from "@/components/providers/SessionProvider";
import { fetchDashboardRows, type DashboardRows } from "@/lib/dashboard";
import { createClient } from "@/lib/supabase";

/** Home's rows, shared by the dashboard, its header and the week in review. */
export function useDashboardRows(serverRows?: DashboardRows) {
  const userId = useUserId();
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: () => fetchDashboardRows(createClient(), userId),
    initialData: serverRows,
  });
}
