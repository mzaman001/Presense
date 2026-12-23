"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useUserId } from "@/components/providers/SessionProvider";
import { friendlyError } from "@/lib/friendly-error";
import { createClient } from "@/lib/supabase";
import { useAppStore, type UserSettings } from "@/store/useAppStore";
import type { Database } from "@/types/database.types";

type SettingsUpdate = Database["public"]["Tables"]["user_settings"]["Update"];

const SAVE_AFTER_MS = 600;

/** Same keys with the same values (a settings row is flat JSON). */
function sameSettings(a: UserSettings, b: UserSettings): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every(
    (key) => JSON.stringify(a[key]) === JSON.stringify(b[key]),
  );
}

const read = () => useAppStore.getState().userSettings;
const write = (patch: UserSettings) =>
  useAppStore.getState().setUserSettings({ ...read(), ...patch });

export type SaveStatus = "idle" | "saving" | "saved";

export interface SavedSettings {
  settings: UserSettings;
  status: SaveStatus;
  /** Changes the app at once and saves a moment later. */
  update: (patch: SettingsUpdate) => void;
  /** Saves what's waiting now. Resolves once every save has finished. */
  flush: () => Promise<void>;
  /** Takes in a change the database already has. */
  adopt: (patch: UserSettings) => void;
}

/**
 * The user's settings, edited in place. The app's store is the one copy: a
 * change shows everywhere at once, and only the changed fields are saved, a
 * moment after the last one. Leaving the page, or the app, saves straight
 * away.
 */
export function useSavedSettings(): SavedSettings {
  const userId = useUserId();
  const supabase = useMemo(() => createClient(), []);
  const settings = useAppStore((s) => s.userSettings);
  const [status, setStatus] = useState<SaveStatus>("idle");

  const waiting = useRef<SettingsUpdate>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // One save at a time, so an older one can't land after a newer one.
  const saves = useRef<Promise<void>>(Promise.resolve());
  // Fields changed here win over the refresh below.
  const touched = useRef(new Set<string>());

  const retry = useRef(() => {});

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    const patch = waiting.current;
    if (Object.keys(patch).length === 0) return saves.current;
    waiting.current = {};
    setStatus("saving");
    saves.current = saves.current.then(async () => {
      const { error } = await supabase
        .from("user_settings")
        .update(patch)
        .eq("user_id", userId);
      if (error) {
        // Still on screen, and sent again with the next change.
        waiting.current = { ...patch, ...waiting.current };
        setStatus("idle");
        toast.error("Couldn't save your settings", {
          description: friendlyError(error),
          action: { label: "Try again", onClick: () => retry.current() },
        });
        return;
      }
      setStatus("saved");
    });
    return saves.current;
  }, [supabase, userId]);

  // The toast outlives the page, so it reaches the save through a ref.
  useEffect(() => {
    retry.current = () => void flush();
  }, [flush]);

  const adopt = useCallback((patch: UserSettings) => {
    for (const key of Object.keys(patch)) touched.current.add(key);
    write(patch);
  }, []);

  const update = useCallback(
    (patch: SettingsUpdate) => {
      adopt(patch as UserSettings);
      // The next load's first paint reads this before the server's answer.
      if (patch.reduce_motion != null)
        localStorage.setItem(
          "presense_reduce_motion",
          String(patch.reduce_motion),
        );
      waiting.current = { ...waiting.current, ...patch };
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
    },
    [adopt, flush],
  );

  useEffect(() => {
    if (status !== "saved") return;
    const id = setTimeout(() => setStatus("idle"), 2000);
    return () => clearTimeout(id);
  }, [status]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void flush();
    };
  }, [flush]);

  // The store already has this user's row; this picks up a change made on
  // another device since.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from("user_settings")
        .select("*")
        .eq("user_id", userId)
        .single();
      if (cancelled) return;
      const current = read();
      if (error || !data) {
        // With the stored copy on screen, a failed refresh changes nothing.
        if (Object.keys(current).length === 0)
          toast.error("Couldn't load your settings", {
            description: "Check your connection and open Settings again.",
          });
        return;
      }
      const mine = Object.fromEntries(
        [...touched.current].map((key) => [key, current[key]]),
      );
      const fresh = { ...(data as UserSettings), ...mine };
      // Only when something differs: every reader in the shell re-renders
      // on a new object.
      if (!sameSettings(current, fresh))
        useAppStore.getState().setUserSettings(fresh);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, userId]);

  return { settings, status, update, flush, adopt };
}
