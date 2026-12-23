import { Suspense } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { render } from "@/lib/__tests__/test-utils";
import type { TrashEntry, TrashType } from "@/lib/trash";

// Restoring showed "Unknown error" (Supabase errors aren't Error objects) or
// raw database text; restoring a repeating task whose next copy is already
// active failed on the one-active-copy index with no explanation.

const toastError = vi.fn();
const toastSuccess = vi.fn();
vi.mock("sonner", () => ({
  toast: {
    error: (...a: unknown[]) => toastError(...a),
    success: (...a: unknown[]) => toastSuccess(...a),
  },
}));

let updateResult: { error: { code: string; message: string } | null } = {
  error: null,
};
// The list query (fetchTrash) chains select/eq/order/limit/overrideTypes,
// once per trash table. Only `items` holds the entry: returning it for every
// table showed three rows (three Restore buttons) once the query refetched.
let deleted = true;
function listQuery(table: string) {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit", "overrideTypes"]) {
    q[m] = () => q;
  }
  q.then = (resolve: (v: unknown) => void) =>
    resolve({
      data:
        table === "items" && deleted
          ? [
              {
                id: "t1",
                deleted_at: "2026-10-06T10:00:00Z",
                title: "Water plants",
              },
            ]
          : [],
      error: null,
    });
  return q;
}

vi.mock("@/lib/supabase", () => ({
  createClient: () => ({
    from: (table: string) => ({
      ...listQuery(table),
      update: (patch: { status: string }) => ({
        eq: async () => {
          if (!updateResult.error) deleted = patch.status === "deleted";
          return updateResult;
        },
      }),
      delete: () => ({ eq: async () => updateResult }),
    }),
  }),
}));

import { TrashList } from "@/app/(app)/trash/TrashList";

const entry: TrashEntry = {
  id: "t1",
  label: "Water plants",
  typeLabel: "Task",
  deletedAt: "2026-10-06T10:00:00Z",
  type: "item",
  table: "items",
};

const clock = { now: Date.parse("2026-10-07T12:00:00Z"), timeZone: "UTC" };

async function renderList(filterType: TrashType | null = null) {
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <TrashList
          filterType={filterType}
          entriesPromise={Promise.resolve([entry])}
          clock={clock}
        />
      </Suspense>,
    );
  });
  // Let the on-mount refetch land first (slower CI runners got it before
  // the click), so the list the test clicks in is the settled one.
  await act(() => new Promise((r) => setTimeout(r, 100)));
  return screen.getByRole("button", { name: "Bring back Water plants" });
}

describe("TrashList", () => {
  beforeEach(() => {
    toastError.mockClear();
    toastSuccess.mockClear();
    deleted = true;
  });

  it("explains a repeating task that's already on the list", async () => {
    updateResult = {
      error: { code: "23505", message: "duplicate key value violates…" },
    };
    fireEvent.click(await renderList());
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Couldn't bring it back", {
        description: "This repeating task is already on your list.",
      }),
    );
  });

  it("never shows database text for other failures", async () => {
    updateResult = { error: { code: "42501", message: "permission denied" } };
    fireEvent.click(await renderList());
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Couldn't bring it back", {
        description: "Please try again.",
      }),
    );
  });

  it("keeps the row when the save fails", async () => {
    updateResult = { error: { code: "42501", message: "permission denied" } };
    fireEvent.click(await renderList());
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(await screen.findByText("Water plants")).toBeInTheDocument();
  });

  it("takes the row away and offers Undo, which puts it back", async () => {
    updateResult = { error: null };
    fireEvent.click(await renderList());
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    await screen.findByText("Nothing in the trash");
    const [words, { action }] = toastSuccess.mock.calls[0] as [
      string,
      { action: { onClick: () => void } },
    ];
    expect(words).toBe("Task brought back");
    act(() => action.onClick());
    expect(await screen.findByText("Water plants")).toBeInTheDocument();
  });

  it("says what a narrowed list leaves out, and how to see it", async () => {
    await renderList("item");
    expect(screen.getByText(/Only tasks/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Show everything" }),
    ).toHaveAttribute("href", "/trash");
    expect(screen.getByText(/^Task, deleted /)).toBeInTheDocument();
  });
});
