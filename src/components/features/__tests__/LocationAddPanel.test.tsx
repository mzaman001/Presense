import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@/lib/__tests__/test-utils";
import { LocationAddPanel } from "@/components/features/LocationAddPanel";
import type { LocationItem } from "@/lib/locations";

vi.mock("@/lib/supabase", () => ({ createClient: vi.fn(() => ({})) }));

const thing = (id: string, item_name: string, location_text: string) =>
  ({ id, item_name, location_text }) as LocationItem;
const KEYS = thing("1", "Keys", "Hall drawer");
const PASSPORT = thing("2", "Passport", "Desk");

// One panel for the whole page, as in LocationsView: it stays mounted while
// closed and is handed a thing to change, or nothing to log a new one.
function Page() {
  const [open, setOpen] = React.useState<LocationItem | "new" | null>(null);
  return (
    <>
      <button onClick={() => setOpen(KEYS)}>edit keys</button>
      <button onClick={() => setOpen(PASSPORT)}>edit passport</button>
      <button onClick={() => setOpen("new")}>log item</button>
      <LocationAddPanel
        isOpen={open !== null}
        onClose={() => setOpen(null)}
        itemToEdit={open === "new" ? null : open}
      />
    </>
  );
}

const press = (name: string) =>
  fireEvent.click(screen.getByText(name, { selector: "button" }));
const thingBox = () => screen.getByLabelText("The thing");
const type = (value: string) =>
  fireEvent.change(thingBox(), { target: { value } });
const warning = () => screen.queryByText("Discard changes?");
const isOpen = () => screen.queryByLabelText("The thing") !== null;
/** Would leaving the page ask first? */
const leavingAsks = () =>
  !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

describe("LocationAddPanel — discard warning", () => {
  beforeEach(() => {
    render(<Page />);
  });

  it.each([
    ["edit then new", ["edit keys", "log item"], ""],
    ["new then edit", ["log item", "edit keys"], "Keys"],
    ["one thing then another", ["edit keys", "edit passport"], "Passport"],
    ["edit, new, edit", ["edit keys", "log item", "edit passport"], "Passport"],
  ])("doesn't warn when nothing was typed: %s", (_, steps, name) => {
    steps.forEach((step, i) => {
      press(step);
      if (i === steps.length - 1) expect(thingBox()).toHaveValue(name);
      press("Cancel");
      expect(warning()).toBeNull();
      expect(isOpen()).toBe(false);
      expect(leavingAsks()).toBe(false);
    });
  });

  it("closes on Escape without warning when nothing was typed", () => {
    press("edit keys");
    press("Cancel");
    press("log item");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(warning()).toBeNull();
    expect(isOpen()).toBe(false);
  });

  it("doesn't warn after typing and clearing it again", () => {
    press("edit keys");
    press("Cancel");
    press("log item");
    type("Charger");
    type("");
    press("Cancel");
    expect(warning()).toBeNull();
    expect(isOpen()).toBe(false);
  });

  it.each(["edit keys", "log item"])(
    "still warns about a real change: %s",
    (step) => {
      press("edit passport");
      press("Cancel");
      press(step);
      type("Charger");
      expect(leavingAsks()).toBe(true);
      press("Cancel");
      expect(warning()).toBeInTheDocument();
      expect(isOpen()).toBe(true);
    },
  );

  it("still warns about a real change on Escape", () => {
    press("edit keys");
    type("Car keys");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(warning()).toBeInTheDocument();
    expect(isOpen()).toBe(true);
  });
});
