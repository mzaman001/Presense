import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InboxSummary } from "../InboxSummary";
import { InboxView } from "../InboxView";

const route = vi.hoisted(() => vi.fn());
const update = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("@/lib/inbox-route", () => ({ routeInboxItem: route }));
vi.mock("@/hooks/useRealtime", () => ({ useRealtime: vi.fn() }));
vi.mock("@/components/providers/SessionProvider", () => ({
  useUserId: () => "user-1",
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/supabase", () => ({
  createClient: () => ({
    from: () => ({ update: () => ({ eq: update }) }),
  }),
}));

const items = ["Ask Maya", "Reading corner", "Spare charger"].map(
  (title, i) => ({ id: `i${i}`, title, user_id: "user-1" }),
);

function show(list = items) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData(["inbox-tasks"], list);
  client.setQueryData(["inbox-tasks", "count", "user-1"], list.length);
  render(
    <QueryClientProvider client={client}>
      <InboxSummary itemsPromise={Promise.resolve(list)} />
      <InboxView itemsPromise={Promise.resolve(list)} />
    </QueryClientProvider>,
  );
  const titles = () =>
    client
      .getQueryData<typeof items>(["inbox-tasks"])!
      .map((item) => item.title);
  const badge = () =>
    client.getQueryData<number>(["inbox-tasks", "count", "user-1"]);
  return { titles, badge };
}

const undoLast = () =>
  toast.success.mock.calls.at(-1)![1].action.onClick() as Promise<void>;

beforeEach(() => {
  route.mockResolvedValue(vi.fn().mockResolvedValue(undefined));
  update.mockResolvedValue({ error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("InboxView", () => {
  it("offers all three places on every thought", () => {
    show();
    for (const place of ["Do", "Think", "Remember"])
      expect(
        screen.getByRole("button", { name: `${place}: Ask Maya` }),
      ).toBeTruthy();
    expect(screen.getByText("3 thoughts to sort")).toBeTruthy();
  });

  it("sorts a thought once, however often its button is pressed", async () => {
    const { titles, badge } = show();
    const button = screen.getByRole("button", { name: "Think: Ask Maya" });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(route).toHaveBeenCalledTimes(1);
    expect(route.mock.calls[0].slice(1)).toEqual([items[0], "think"]);
    expect(titles()).toEqual(["Reading corner", "Spare charger"]);
    expect(badge()).toBe(2);
  });

  it("puts an undone thought back where it was", async () => {
    const { titles, badge } = show();
    fireEvent.click(screen.getByRole("button", { name: "Do: Reading corner" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    await undoLast();
    expect(titles()).toEqual(items.map((item) => item.title));
    expect(badge()).toBe(3);
  });

  it("keeps the thought and says so when sorting fails", async () => {
    route.mockRejectedValue(new Error("offline"));
    const { titles } = show();
    fireEvent.click(screen.getByRole("button", { name: "Do: Ask Maya" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(titles()).toEqual(items.map((item) => item.title));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("keeps the thought when it can't be moved to trash", async () => {
    update.mockResolvedValue({ error: { message: "nope" } });
    const { titles } = show();
    fireEvent.click(
      screen.getByRole("button", { name: "Move to trash: Ask Maya" }),
    );
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(titles()).toEqual(items.map((item) => item.title));
  });

  it("moves the keyboard on to the next thought", () => {
    show();
    // A click with no pointer behind it is what Enter and Space send.
    fireEvent.click(screen.getByRole("button", { name: "Do: Ask Maya" }), {
      detail: 0,
    });
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Do: Reading corner",
    );
  });

  it("says so when everything is sorted", () => {
    show([]);
    expect(screen.getByText("All sorted")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Nothing on the wire" }),
    ).toBeTruthy();
  });
});
