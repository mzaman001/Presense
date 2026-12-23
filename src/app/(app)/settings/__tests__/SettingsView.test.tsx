import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider } from "@/components/providers/SessionProvider";
import { useAppStore } from "@/store/useAppStore";
import { SettingsView } from "../SettingsView";

// The section comes from the address, and history.pushState moves it, as
// Next's own useSearchParams does.
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const listeners = new Set<() => void>();
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    window.history[method] = (...args) => {
      original(...args);
      listeners.forEach((l) => l());
    };
  }
  const subscribe = (l: () => void) => {
    listeners.add(l);
    window.addEventListener("popstate", l);
    return () => {
      listeners.delete(l);
      window.removeEventListener("popstate", l);
    };
  };
  return {
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(subscribe, () => window.location.search),
      ),
  };
});

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const push = vi.hoisted(() => ({
  enablePush: vi.fn(async () => "subscribed" as const),
  disablePush: vi.fn(async () => "unsubscribed" as const),
  sendTestPush: vi.fn(async () => ({ ok: true as const, sent: 1 })),
}));
vi.mock("@/lib/push", () => push);

const stored = {
  user_id: "user-123",
  display_name: "Test",
  timezone: "UTC",
  theme: "warm",
  color_mode: "dark",
  reduce_motion: false,
  daily_capacity_minutes: 240,
  do_categories: ["work", "health"],
  do_category_colors: { health: "#4ADE80" },
};

interface Write {
  table: string;
  values: Record<string, unknown>;
  filters: unknown[][];
}
let writes: Write[] = [];
let saveError: unknown = null;
let refresh: Promise<{ data: unknown; error: unknown }>;
let respond: (data: unknown, error?: unknown) => void;
const rpc = vi.fn(async () => ({ error: null }));

vi.mock("@/lib/supabase", () => ({
  createClient: () => ({
    auth: { signOut: vi.fn() },
    rpc,
    from: (table: string) => {
      let write: Write | undefined;
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "neq", "lt", "single"])
        q[m] = (...args: unknown[]) => {
          write?.filters.push([m, ...args]);
          return q;
        };
      q.update = (values: Record<string, unknown>) => {
        write = { table, values, filters: [] };
        writes.push(write);
        return q;
      };
      q.then = (resolve: (v: unknown) => unknown) =>
        (write
          ? Promise.resolve({ data: null, error: saveError })
          : table === "items"
            ? Promise.resolve({
                data: [{ category: "work" }, { category: "Work" }],
                error: null,
              })
            : refresh
        ).then(resolve);
      return q;
    },
  }),
}));

const settings = () => useAppStore.getState().userSettings;
const saved = () =>
  writes.filter((w) => w.table === "user_settings").map((w) => w.values);
const nameInput = () =>
  screen.getByRole<HTMLInputElement>("textbox", { name: "Display name" });
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

function open(section?: string) {
  window.history.replaceState(
    null,
    "",
    section ? `/settings?section=${section}` : "/settings",
  );
  return render(<SettingsView />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <SessionProvider user={{ id: "user-123", email: "test@example.com" }}>
        <QueryClientProvider client={new QueryClient()}>
          {children}
        </QueryClientProvider>
      </SessionProvider>
    ),
  });
}

let phone = false;

beforeEach(() => {
  writes = [];
  saveError = null;
  phone = false;
  refresh = new Promise((resolve) => {
    respond = (data, error = null) => resolve({ data, error });
  });
  vi.clearAllMocks();
  window.matchMedia = vi.fn(() => ({
    matches: phone,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as never;
  window.scrollTo = vi.fn() as never;
  localStorage.clear();
  useAppStore.getState().setUserSettings({ ...stored });
});

describe("Settings: saving", () => {
  it("shows the stored settings at once, before the refresh returns", () => {
    open();
    expect(nameInput().value).toBe("Test");
  });

  it("leaves the store alone when the refresh finds nothing new", async () => {
    open();
    const before = settings();
    await act(async () => respond({ ...stored }));
    await wait(700);
    expect(settings()).toBe(before);
    expect(saved()).toEqual([]);
  });

  it("shows a change made elsewhere, without saving it back", async () => {
    open();
    await act(async () => respond({ ...stored, display_name: "Remote" }));
    expect(nameInput().value).toBe("Remote");
    await wait(700);
    expect(saved()).toEqual([]);
  });

  it("keeps an edit made before the refresh, and saves only that field", async () => {
    open();
    fireEvent.change(nameInput(), { target: { value: "Mine" } });
    expect(settings().display_name).toBe("Mine");
    await act(async () =>
      respond({ ...stored, display_name: "Remote", theme: "cool" }),
    );
    expect(nameInput().value).toBe("Mine");
    expect(settings().theme).toBe("cool");
    await waitFor(() => expect(saved()).toEqual([{ display_name: "Mine" }]));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("saves straight away when the page is left", () => {
    const { unmount } = open();
    fireEvent.change(nameInput(), { target: { value: "Quick" } });
    unmount();
    return waitFor(() => expect(saved()).toEqual([{ display_name: "Quick" }]));
  });

  it("keeps a change that didn't save and sends it again", async () => {
    open("focus");
    saveError = { message: "Failed to fetch" };
    fireEvent.click(screen.getByRole("button", { name: "Focus length: more" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(settings().pomodoro_duration).toBe(30);
    saveError = null;
    act(() => toast.error.mock.calls[0][1].action.onClick());
    await waitFor(() => expect(saved()).toHaveLength(2));
    expect(saved()[1]).toEqual({ pomodoro_duration: 30 });
  });

  it("waits for the database when the store has no settings yet", async () => {
    useAppStore.getState().setUserSettings({});
    open();
    expect(screen.queryByRole("textbox")).toBeNull();
    await act(async () => respond({ ...stored }));
    expect(nameInput().value).toBe("Test");
  });

  it("says so when there is nothing to show and loading fails", async () => {
    useAppStore.getState().setUserSettings({});
    open();
    await act(async () => respond(null, { message: "Failed to fetch" }));
    expect(toast.error).toHaveBeenCalledOnce();
  });
});

describe("Settings: sections", () => {
  it("opens the one in the address, and an unknown one as Account", () => {
    const { unmount } = open("focus");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Focus",
    );
    unmount();
    open("nonsense");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Account",
    );
  });

  it("switches in place and marks the open one", () => {
    open();
    const link = screen.getByRole("link", { name: /Focus/ });
    fireEvent.click(link);
    expect(window.location.search).toBe("?section=focus");
    expect(link).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("switch", { name: "Start breaks automatically" }),
    ).toHaveAttribute("aria-checked", "false");
  });

  it("on a phone, moves the focus into the section and back to its row", async () => {
    phone = true;
    open();
    fireEvent.click(screen.getByRole("link", { name: /Data/ }));
    expect(screen.getByRole("heading", { name: "Data" })).toHaveFocus();
    fireEvent.click(screen.getByRole("link", { name: "All settings" }));
    await waitFor(() => expect(window.location.search).toBe(""));
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /Data/ })).toHaveFocus(),
    );
  });
});

describe("Settings: appearance and ritual", () => {
  it("changes the theme at once and keeps the other settings", async () => {
    open("appearance");
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(settings()).toMatchObject({ color_mode: "light", theme: "warm" });
    await waitFor(() => expect(saved()).toEqual([{ color_mode: "light" }]));
  });

  it("remembers reduced motion for the next load's first paint", () => {
    open("appearance");
    fireEvent.click(screen.getByRole("switch", { name: "Reduce motion" }));
    expect(localStorage.getItem("presense_reduce_motion")).toBe("true");
  });

  it("changes a ritual time from its card", () => {
    useAppStore
      .getState()
      .setUserSettings({ ...stored, nudge_time: "08:00:00" });
    open("ritual");
    expect(screen.getByText("8:00 AM")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Change morning planning time" }),
    );
    fireEvent.click(screen.getByRole("option", { name: "7:15 AM" }));
    expect(settings().nudge_time).toBe("07:15");
  });

  it("steps the capacity and stops at the ends", () => {
    useAppStore
      .getState()
      .setUserSettings({ ...stored, daily_capacity_minutes: 690 });
    open("ritual");
    const more = screen.getByRole("button", { name: "Daily capacity: more" });
    fireEvent.click(more);
    expect(screen.getByText("12 h")).toBeInTheDocument();
    expect(more).toBeDisabled();
  });
});

describe("Settings: categories", () => {
  it("counts open tasks, whatever the capitals", async () => {
    open("tasks");
    const work = screen.getByRole("button", { name: /^Edit work/ });
    expect(await within(work).findByText("2 open tasks")).toBeInTheDocument();
  });

  it("renames after saving, and carries the colour along", async () => {
    open("tasks");
    fireEvent.click(screen.getByRole("button", { name: /^Edit health/ }));
    const field = screen.getByRole("textbox", { name: "Rename health" });
    fireEvent.change(field, { target: { value: "Body" } });
    fireEvent.blur(field);
    await waitFor(() =>
      expect(settings().do_categories).toEqual(["work", "body"]),
    );
    expect(rpc).toHaveBeenCalledWith(
      "rename_category",
      expect.objectContaining({
        p_old_category: "health",
        p_new_category: "body",
      }),
    );
    expect(settings().do_category_colors).toEqual({ body: "#4ADE80" });
    // The database did it; nothing is left to save.
    await wait(700);
    expect(saved()).toEqual([]);
  });

  it("refuses a name that's taken", async () => {
    open("tasks");
    const field = screen.getByRole("textbox", { name: "New category name" });
    fireEvent.change(field, { target: { value: " Work " } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(toast.error).toHaveBeenCalledOnce();
    expect(settings().do_categories).toEqual(["work", "health"]);
  });

  it("removes one with a way back", () => {
    open("tasks");
    fireEvent.click(screen.getByRole("button", { name: /^Edit work/ }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(settings().do_categories).toEqual(["health"]);
    act(() => toast.success.mock.calls[0][1].action.onClick());
    expect(settings().do_categories).toEqual(["work", "health"]);
  });
});

describe("Settings: clean up", () => {
  it.each([
    ["Clear finished tasks", "items", ["eq", "status", "done"]],
    ["Clear stale places", "locations", ["neq", "status", "deleted"]],
  ])("%s moves rows to the trash", async (name, table, filter) => {
    open("data");
    fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Move to trash" }),
    );
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].table).toBe(table);
    expect(writes[0].values).toMatchObject({ status: "deleted" });
    expect(writes[0].filters).toContainEqual(["eq", "user_id", "user-123"]);
    expect(writes[0].filters).toContainEqual(filter);
  });
});

describe("Settings: reminders", () => {
  const IPHONE_UA =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
  let permission: NotificationPermission;
  const requestPermission = vi.fn(async () => (permission = "granted"));

  beforeEach(() => {
    permission = "default";
    vi.stubGlobal(
      "Notification",
      class {
        static get permission() {
          return permission;
        }
        static requestPermission = requestPermission;
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reads as off until permission is granted, and asks from the tap", async () => {
    open("reminders");
    const toggle = screen.getByRole("switch", { name: "Reminders" });
    // Unset counts as on, but nothing can arrive without permission.
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(saved()).toEqual([{ notifications_enabled: true }]),
    );
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(push.enablePush).toHaveBeenCalledTimes(1);
  });

  it("explains how to unblock on this device, and recovers once allowed", async () => {
    permission = "denied";
    open("reminders");
    expect(
      screen.getByText(/blocked notifications for Presense/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Reminders" })).toBeNull();
    permission = "granted";
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(
      await screen.findByRole("switch", { name: "Reminders" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(push.enablePush).toHaveBeenCalled();
  });

  it("confirms this device and can send a test", async () => {
    permission = "granted";
    open("reminders");
    expect(await screen.findByText("On for this device.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send a test" }));
    expect(
      await screen.findByText(/Sent. It should arrive/),
    ).toBeInTheDocument();
  });

  it("tells iPhone Safari users to add Presense to the Home Screen", () => {
    vi.stubGlobal("Notification", undefined);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE_UA);
    open("reminders");
    expect(
      screen.getByText(/add Presense to your Home Screen/),
    ).toBeInTheDocument();
    expect(requestPermission).not.toHaveBeenCalled();
  });
});
