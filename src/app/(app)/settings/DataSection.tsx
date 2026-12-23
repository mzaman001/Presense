"use client";

import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { useUserId } from "@/components/providers/SessionProvider";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import type { SavedSettings } from "@/hooks/useSavedSettings";
import { buildExport } from "@/lib/export-data";
import { friendlyError } from "@/lib/friendly-error";
import { moveItemToTrashPatch } from "@/lib/item-lifecycle";
import { createClient } from "@/lib/supabase";
import { Group, Row } from "./parts";

const STALE_DAYS = 30;

export function DataSection({ flush }: SavedSettings) {
  const userId = useUserId();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const [exporting, setExporting] = useState(false);
  const [clearing, setClearing] = useState<"tasks" | "places" | null>(null);

  const exportAll = async () => {
    setExporting(true);
    try {
      await flush();
      // Every table, every row; throws rather than leave anything out.
      const data = await buildExport(supabase, userId);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `presense-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      const { items, threads, locations } = data.counts;
      toast.success("Export downloaded", {
        description: `${items} tasks, ${threads} threads, ${locations} places, plus focus and ritual history.`,
      });
    } catch (err) {
      toast.error("Couldn't export your data", {
        description: friendlyError(err),
      });
    } finally {
      setExporting(false);
    }
  };

  const clearTasks = async () => {
    const { error } = await supabase
      .from("items")
      // completed_at goes too, so a restored task isn't ranked as done.
      .update({ ...moveItemToTrashPatch(), completed_at: null })
      .eq("user_id", userId)
      .eq("status", "done");
    if (error) {
      toast.error("Couldn't clear finished tasks", {
        description: friendlyError(error),
      });
      return;
    }
    for (const key of ["tasks", "dashboard"])
      void queryClient.invalidateQueries({ queryKey: [key] });
    toast.success("Finished tasks moved to the trash");
    setClearing(null);
  };

  const clearPlaces = async () => {
    const before = new Date(Date.now() - STALE_DAYS * 86_400_000);
    const { error } = await supabase
      .from("locations")
      .update(moveItemToTrashPatch())
      .eq("user_id", userId)
      .neq("status", "deleted")
      .lt("updated_at", before.toISOString());
    if (error) {
      toast.error("Couldn't clear old places", {
        description: friendlyError(error),
      });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["locations"] });
    toast.success("Old places moved to the trash");
    setClearing(null);
  };

  return (
    <>
      <Group title="Your data">
        <Row
          label="Export everything"
          note="One file with all your tasks, threads and places"
        >
          <button
            type="button"
            className="chip"
            disabled={exporting}
            onClick={exportAll}
          >
            <Download aria-hidden="true" className="size-[18px]" />
            {exporting ? "Exporting…" : "Export"}
          </button>
        </Row>
      </Group>
      <Group title="Clean up">
        <Row
          label="Clear finished tasks"
          note="They wait in the trash for 30 days"
        >
          <button
            type="button"
            aria-label="Clear finished tasks"
            className="chip"
            onClick={() => setClearing("tasks")}
          >
            Clear
          </button>
        </Row>
        <Row
          label="Clear stale places"
          note={`Things not seen for ${STALE_DAYS} days. They go to the trash too`}
        >
          <button
            type="button"
            aria-label="Clear stale places"
            className="chip"
            onClick={() => setClearing("places")}
          >
            Clear
          </button>
        </Row>
      </Group>
      <ConfirmModal
        isOpen={clearing === "tasks"}
        onClose={() => setClearing(null)}
        onConfirm={clearTasks}
        title="Clear finished tasks?"
        description="Every finished task moves to the trash, where it stays for 30 days."
        confirmLabel="Move to trash"
        confirmDestructive
      />
      <ConfirmModal
        isOpen={clearing === "places"}
        onClose={() => setClearing(null)}
        onConfirm={clearPlaces}
        title="Clear stale places?"
        description={`Everything in Remember you haven't seen for ${STALE_DAYS} days moves to the trash, where it stays for 30 days.`}
        confirmLabel="Move to trash"
        confirmDestructive
      />
    </>
  );
}
