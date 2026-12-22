import React, { Suspense } from "react";
import { render, screen, fireEvent, waitFor, act } from "./test-utils";
import { TEST_USER } from "./test-utils";
import { SessionProvider } from "@/components/providers/SessionProvider";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThreadView } from "@/app/(app)/think/[id]/ThreadView";
import { useAppStore } from "@/store/useAppStore";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Mock Next.js router
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/think",
}));

// Mock Supabase client
const mockSupabase = {
  auth: {
    getUser: vi.fn(),
    signOut: vi.fn(),
  },
  from: vi.fn(),
  channel: vi.fn().mockReturnValue({
    on: vi.fn().mockReturnThis(),
    subscribe: vi.fn().mockReturnThis(),
  }),
  removeChannel: vi.fn(),
};

vi.mock("@/lib/supabase", () => ({
  createClient: vi.fn(() => mockSupabase),
}));

// Setup React Query Client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
    },
  },
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <SessionProvider user={TEST_USER}>
    <QueryClientProvider client={queryClient}>
      <Suspense fallback={<div data-testid="suspense-loading">Loading...</div>}>
        {children}
      </Suspense>
    </QueryClientProvider>
  </SessionProvider>
);

/**
 * A chainable Supabase query stub: every builder method returns the same
 * object, and awaiting it resolves to { data, error }.
 */
type MockQuery = Record<string, ReturnType<typeof vi.fn>> & {
  then: ReturnType<typeof vi.fn>;
};

// Helper function to build a chainable Supabase query mock
function mockSupabaseQuery(
  data: unknown = null,
  error: unknown = null,
): MockQuery {
  // Like Supabase: a list, unless single() asked for the one row.
  const rows = data === null || Array.isArray(data) ? data : [data];
  const query: MockQuery = {
    select: vi.fn().mockImplementation(() => query),
    eq: vi.fn().mockImplementation(() => query),
    in: vi.fn().mockImplementation(() => query),
    ilike: vi.fn().mockImplementation(() => query),
    order: vi.fn().mockImplementation(() => query),
    limit: vi.fn().mockImplementation(() => query),
    or: vi.fn().mockImplementation(() => query),
    update: vi.fn().mockImplementation(() => query),
    insert: vi.fn().mockImplementation(() => query),
    delete: vi.fn().mockImplementation(() => query),
    single: vi.fn().mockImplementation(() => ({
      ...query,
      then: (resolve: (r: unknown) => unknown) => resolve({ data, error }),
    })),
    maybeSingle: vi.fn().mockImplementation(() => query),
    then: vi.fn().mockImplementation((onfulfilled) => {
      return Promise.resolve(onfulfilled({ data: rows, error }));
    }),
  };
  query.then = vi
    .fn()
    .mockImplementation((resolve) => resolve({ data: rows, error }));
  return query;
}

describe("Phase 5 Challenger - Think Thread Entry Persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Mock matchMedia for jsdom
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    // Reset Zustand store state
    useAppStore.setState({
      isCaptureModalOpen: false,
      isSearchModalOpen: false,
      isSettingsModalOpen: false,
      userSettings: {},
    });
  });

  describe("Think Space Entry Add/Delete", () => {
    // Entries used to be rebuilt from the page's copy and written whole
    // (overwriting anything added meanwhile), and deleted by position. They
    // now go through append_thread_entry / remove_thread_entry, which change
    // only the one entry.
    it("adds one entry on the server and deletes by the entry's own timestamp", async () => {
      const FIRST = "2026-10-08T09:00:00.000Z";
      const SECOND = "2026-10-08T09:05:00.000Z";
      const initialThread = {
        id: "thread-123",
        title: "Project Brainstorm",
        color_accent: "#FBBF24",
        entries: [{ text: "First thought", created_at: FIRST }],
        stale_prompt: null,
        status: "active",
        is_pinned: false,
      };

      const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => ({
        data:
          fn === "append_thread_entry"
            ? [...initialThread.entries, args.p_entry]
            : [],
        error: null,
      }));
      (mockSupabase as unknown as { rpc: typeof rpc }).rpc = rpc;
      const mockUpdate = vi
        .fn()
        .mockReturnValue(mockSupabaseQuery({ success: true }));

      mockSupabase.auth.getUser.mockResolvedValue({
        data: { user: { id: "user-123" } },
      });

      mockSupabase.from.mockImplementation((table) => {
        if (table === "threads") {
          const query = mockSupabaseQuery(initialThread);
          query.update = mockUpdate;
          return query;
        }
        return mockSupabaseQuery([]);
      });

      useAppStore.setState({
        prefetchedThreads: { "thread-123": initialThread },
      });

      let unmount: () => void;
      await act(async () => {
        const res = render(
          <ThreadView
            id="thread-123"
            threadPromise={Promise.resolve(undefined)}
            clock={{ timeZone: "UTC", now: Date.now() }}
          />,
          { wrapper },
        );
        unmount = res.unmount;
      });
      await screen.findByDisplayValue("Project Brainstorm");

      const textarea = screen.getByPlaceholderText(/continue the thought/i);
      fireEvent.change(textarea, { target: { value: "Second thought" } });
      const submitBtn = textarea
        .closest("form")!
        .querySelector('button[type="submit"]') as HTMLButtonElement;
      fireEvent.click(submitBtn);

      await waitFor(() =>
        expect(rpc).toHaveBeenCalledWith("append_thread_entry", {
          p_thread_id: "thread-123",
          p_entry: expect.objectContaining({ text: "Second thought" }),
        }),
      );
      // Never the whole array from this page's copy.
      expect(mockUpdate).not.toHaveBeenCalledWith(
        expect.objectContaining({ entries: expect.anything() }),
      );

      const threadWithTwoEntries = {
        ...initialThread,
        entries: [
          { text: "First thought", created_at: FIRST },
          { text: "Second thought", created_at: SECOND },
        ],
      };
      useAppStore.setState({
        prefetchedThreads: { "thread-123": threadWithTwoEntries },
      });
      mockSupabase.from.mockImplementation((table) => {
        if (table === "threads") {
          const query = mockSupabaseQuery(threadWithTwoEntries);
          query.update = mockUpdate;
          return query;
        }
        return mockSupabaseQuery([]);
      });

      // As after a reload.
      queryClient.clear();
      await act(async () => {
        unmount();
        render(
          <ThreadView
            id="thread-123"
            threadPromise={Promise.resolve(undefined)}
            clock={{ timeZone: "UTC", now: Date.now() }}
          />,
          { wrapper },
        );
      });
      await screen.findByDisplayValue("Project Brainstorm");

      const deleteButtons = screen.getAllByRole("button", {
        name: "Delete entry",
      });
      expect(deleteButtons.length).toBe(2);
      fireEvent.click(deleteButtons[0]);
      fireEvent.click(await screen.findByRole("button", { name: "Delete" }));

      await waitFor(() =>
        expect(rpc).toHaveBeenCalledWith("remove_thread_entry", {
          p_thread_id: "thread-123",
          p_created_at: FIRST,
        }),
      );
    });
  });
});
