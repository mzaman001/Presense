import { beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { routeCapture } from "@/lib/capture-router";
import { editCaptureItem, withDestination } from "@/lib/capture-destination";
import { flushOutbox, rowsForCapture } from "@/lib/capture-outbox";

// Sorting shortens the title for the space it guessed ("at night" becomes a
// time, "My old postcards are in the" becomes a name). Choosing another
// space used to save that shortened title, and the rest of the words were
// gone for good.

const USER = "user-1";
const route = async (text: string) => (await routeCapture(text, {}))[0];

describe("changing where a capture goes", () => {
  it("keeps every word of a task sent to Think or Inbox instead", async () => {
    const item = await route("Call Mum about the trip tonight");
    expect(item.destinationId).toBe("do");

    const [thread, inbox] = rowsForCapture(USER, [
      withDestination(item, "think"),
      withDestination(item, "inbox"),
    ]);
    expect(thread.row).toMatchObject({
      title: "Call Mum about the trip tonight",
      entries: [
        expect.objectContaining({ text: "Call Mum about the trip tonight" }),
      ],
    });
    expect(inbox.row.title).toBe("Call Mum about the trip tonight");
  });

  it("keeps every word of a place sent to Think instead", async () => {
    const item = await route("My old postcards are in the red box");
    expect(item.destinationId).toBe("locations");

    const [thread] = rowsForCapture(USER, [withDestination(item, "think")]);
    expect(thread.row.title).toBe("My old postcards are in the red box");
  });

  it("gives Do and Remember their own reading of the words", async () => {
    const place = await route("My old postcards are in the red box");
    expect(withDestination(place, "do").title).toBe(
      "My old postcards are in the red box",
    );
    // A date makes it an appointment, until the user says otherwise.
    const task = await route("The dentist is at the mall tomorrow");
    expect(task.destinationId).toBe("do");
    const [location] = rowsForCapture(USER, [
      withDestination(task, "locations"),
    ]);
    expect(location.row).toMatchObject({
      item_name: "Dentist",
      location_text: "mall tomorrow",
    });
  });

  it.each([
    "Call Mum about the trip tonight",
    "My old postcards are in the red box",
    "I left my keys under the mat",
    "what if we moved next year",
    "red shoes",
  ])("switching away and back changes nothing: %s", async (text) => {
    const item = await route(text);
    const home = item.destinationId;
    let there = item;
    for (const id of ["do", "think", "locations", "inbox", "do"] as const)
      there = withDestination(there, id);
    const back = withDestination(there, home);
    const saved = (i: typeof item) => {
      const [{ table, row }] = rowsForCapture(USER, [i], new Date(0));
      return { table, ...row, id: "" };
    };
    expect(saved(back)).toEqual(saved(item));
  });

  it("gives each item of a longer capture only its own words", async () => {
    const items = await routeCapture(
      "Call the bank tomorrow. My keys are in the drawer",
      {},
    );
    expect(items.map((i) => withDestination(i, "think").title)).toEqual([
      "Call the bank tomorrow",
      "My keys are in the drawer",
    ]);
  });

  it("names a thing by all its words when no place is recognised", async () => {
    const item = await route("The passport went to Dad");
    const [location] = rowsForCapture(USER, [
      withDestination(item, "locations"),
    ]);
    expect(location.row).toMatchObject({
      item_name: "The passport went to Dad",
      location_text: "The passport went to Dad",
    });
  });

  it("reads the thing and place for Remember after a stop in Inbox", async () => {
    const item = await route("The spare key is under the flowerpot");
    const inbox = withDestination(item, "inbox");
    expect(inbox.title).toBe("The spare key is under the flowerpot");
    const [location] = rowsForCapture(USER, [
      withDestination(inbox, "locations"),
    ]);
    expect(location.row).toMatchObject({
      item_name: "Spare key",
      location_text: "under the flowerpot",
    });
  });

  it("keeps a place that itself says where it is", async () => {
    const item = await route("The key is in the box that is in the hall");
    expect(item).toMatchObject({
      item_name: "Key",
      title: "box that is in the hall",
    });
  });

  it("doesn't put a date on a thought sent to Inbox", async () => {
    const item = await route("what if we moved next year");
    expect(withDestination(item, "do").deadline).toBeTruthy();
    expect(
      withDestination(withDestination(item, "do"), "inbox").deadline ?? null,
    ).toBeNull();
  });
});

describe("edits made in Review", () => {
  it("wins over the original words in every space", async () => {
    const item = editCaptureItem(await route("Call Mum tonight"), {
      title: "Ring Mum about Sunday",
    });
    expect(withDestination(item, "think").title).toBe("Ring Mum about Sunday");
    expect(withDestination(item, "inbox").title).toBe("Ring Mum about Sunday");
    const back = withDestination(withDestination(item, "think"), "do");
    expect(back.title).toBe("Ring Mum about Sunday");
    expect(back.deadline).toBe(item.deadline);
  });

  it("keeps a changed or cleared date when switching away and back", async () => {
    const item = await route("Call Mum tonight");
    const cleared = editCaptureItem(item, { deadline: null });
    const back = withDestination(withDestination(cleared, "think"), "do");
    expect(back.deadline).toBeNull();
    expect(back.title).toBe("Call Mum");
  });

  it("keeps an edited thing and place, there and elsewhere", async () => {
    const item = editCaptureItem(
      await route("My old postcards are in the red box"),
      { title: "blue tin" },
    );
    const thought = withDestination(item, "think");
    expect(thought.title).toBe("Old postcards: blue tin");
    expect(withDestination(thought, "locations")).toMatchObject({
      item_name: "Old postcards",
      title: "blue tin",
    });
  });

  it("typing a change and undoing it is not an edit", async () => {
    const item = await route("Call Mum tonight");
    const typed = editCaptureItem(item, { title: "Call Mumm" });
    const undone = editCaptureItem(typed, { title: "Call Mum" });
    expect(withDestination(undone, "think").title).toBe("Call Mum tonight");
  });

  it("reads the thing and place from edited words", async () => {
    const item = editCaptureItem(await route("red shoes"), {
      title: "The red shoes are in the hall cupboard",
    });
    expect(withDestination(item, "locations")).toMatchObject({
      item_name: "Red shoes",
      title: "hall cupboard",
    });
  });
});

describe("captures from before items kept their own words", () => {
  beforeEach(() => localStorage.clear());

  it("switches an item with no original text without losing its title", () => {
    const old = {
      type: "task" as const,
      title: "Buy milk",
      destination: "Do",
      destinationId: "do" as const,
      confidence: 1,
      reason: "old",
    };
    const thought = withDestination(old, "think");
    expect(thought.title).toBe("Buy milk");
    expect(withDestination(thought, "do").title).toBe("Buy milk");
  });

  it("still syncs a capture queued on the device by an earlier version", async () => {
    const row = {
      id: "t1",
      user_id: USER,
      title: "red box",
      entries: [{ text: "red box", created_at: "x", starred: false }],
    };
    localStorage.setItem(
      `presense_capture_outbox_v1:${USER}`,
      JSON.stringify([
        {
          id: "c1",
          text: "My old postcards are in the red box",
          rows: [{ table: "threads", row }],
          createdAt: "2026-12-01T00:00:00Z",
          attempts: 1,
        },
      ]),
    );
    const sent: unknown[] = [];
    const client = {
      from: () => ({
        insert: async (r: unknown) => {
          sent.push(r);
          return { error: null };
        },
      }),
    } as unknown as SupabaseClient<Database>;
    const { remaining } = await flushOutbox(client, USER);
    expect(sent).toEqual([row]);
    expect(remaining).toEqual([]);
  });
});
