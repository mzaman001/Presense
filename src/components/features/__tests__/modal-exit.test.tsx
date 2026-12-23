import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { AnimatePresence, LazyMotion, domMax } from "framer-motion";
import { Sheet } from "@/components/ui/Sheet";

// DynamicModals mounts each modal only while it's open, inside an
// AnimatePresence, so closing one should play its exit animation before it
// leaves the DOM. It used to vanish in the same frame: the modal dropped out
// of the tree with nothing holding it, so the exits it declares never ran.

function Providers({ children }: { children: React.ReactNode }) {
  return <LazyMotion features={domMax}>{children}</LazyMotion>;
}

describe("modal exit animations", () => {
  beforeEach(() => {
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as never;
  });

  it("a Sheet removed by its parent animates out instead of vanishing", async () => {
    function Host({ show }: { show: boolean }) {
      return (
        <AnimatePresence>
          {show && (
            <Sheet key="sheet" isOpen onClose={() => {}} ariaLabel="Panel">
              content
            </Sheet>
          )}
        </AnimatePresence>
      );
    }
    const { rerender } = render(
      <Providers>
        <Host show />
      </Providers>,
    );
    await screen.findByRole("dialog", { name: "Panel" });

    rerender(
      <Providers>
        <Host show={false} />
      </Providers>,
    );

    expect(screen.getByRole("dialog", { name: "Panel" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), {
      timeout: 2000,
    });
  });
});
