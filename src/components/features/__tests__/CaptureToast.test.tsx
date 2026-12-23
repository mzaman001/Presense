import React from "react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { toast } from "sonner";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@/lib/__tests__/test-utils";
import { CaptureModal } from "@/components/features/CaptureModal";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { routeCapture } from "@/lib/capture-router";
import { useAppStore } from "@/store/useAppStore";

vi.mock("@/lib/supabase", () => ({
  createClient: vi.fn(() => ({
    from: () => ({ insert: async () => ({ error: null }) }),
  })),
}));

// As in DynamicModals: the panel exists only while it's open.
function App() {
  const open = useAppStore((s) => s.isCaptureModalOpen);
  return (
    <>
      <ToastProvider />
      {open && <CaptureModal />}
    </>
  );
}

const setOpen = (open: boolean) =>
  act(() => useAppStore.setState({ isCaptureModalOpen: open }));
const shownToast = (text: string) =>
  [...document.querySelectorAll("[data-sonner-toast]")].find(
    (el) =>
      el.textContent?.includes(text) &&
      el.getAttribute("data-removed") !== "true",
  );

async function capture(text: string) {
  setOpen(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Capture" }), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
  await waitFor(() => expect(shownToast("Saved to Do")).toBeTruthy());
}

// On a phone the toast sits over the lower half of the capture panel, where
// the date is, so capturing twice in a row hid the second one's date.
describe("the 'Saved to' toast and the next capture", () => {
  // The first capture loads the date parser, which can take longer than
  // waitFor's second when the whole suite is running.
  beforeAll(async () => {
    await routeCapture("Buy milk", {});
  });
  beforeEach(() => {
    localStorage.clear();
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as never;
    useAppStore.setState({
      isCaptureModalOpen: false,
      captureModalPrefill: null,
      userSettings: {},
    });
    render(<App />);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    act(() => {
      toast.dismiss();
    });
  });

  it("goes when capture opens again, and shows again for the next save", async () => {
    await capture("Buy milk");
    setOpen(false);
    expect(shownToast("Saved to Do")).toBeTruthy();

    setOpen(true);
    await waitFor(() => expect(shownToast("Saved to Do")).toBeFalsy());

    await capture("Buy eggs");
    expect(shownToast("Saved to Do")).toBeTruthy();
  });

  it("leaves errors and Undo alone", async () => {
    await capture("Buy milk");
    setOpen(false);
    act(() => {
      toast.error("Couldn't save the change");
      toast.success("Task moved to trash", {
        action: { label: "Undo", onClick: () => {} },
      });
    });
    await waitFor(() => expect(shownToast("Undo")).toBeTruthy());

    setOpen(true);
    await waitFor(() => expect(shownToast("Saved to Do")).toBeFalsy());
    expect(shownToast("Couldn't save the change")).toBeTruthy();
    expect(shownToast("Undo")).toBeTruthy();
  });

  it("leaves the offline notice alone", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await capture("Buy milk");
    setOpen(false);
    setOpen(true);
    await act(() => new Promise((done) => setTimeout(done, 300)));
    expect(shownToast("Saved on this device")).toBeTruthy();
  });
});
