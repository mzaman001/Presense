import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { RemindMeRow } from "../RemindMeRow";

vi.mock("@/lib/supabase", () => ({ createClient: () => ({}) }));

afterEach(() => vi.unstubAllGlobals());

// It used to open Settings, over a task that wasn't saved yet.
it("says how to unblock reminders without leaving the task", async () => {
  vi.stubGlobal("Notification", { permission: "denied" });
  render(<RemindMeRow value="" onChange={() => {}} settings={undefined} />);
  fireEvent.click(screen.getByRole("button", { name: /Remind me/ }));
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Turn them on" }));
  expect(screen.getByRole("status")).toHaveTextContent(
    /blocked notifications for Presense/,
  );
});
