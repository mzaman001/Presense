import type { ReactNode } from "react";
import { ContextualTip } from "@/components/ui/ContextualTip";
import { RememberLand } from "@/components/ui/PlaceLand";

/**
 * The scene, the title and the tip live in the layout, so they paint with the
 * first bytes and stay put while the list streams in underneath.
 */
export default function RememberLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative">
      <RememberLand />
      <h1 className="home-title font-heading text-[var(--text-1)]">Remember</h1>
      <p className="think-lede">Where your things are</p>
      <ContextualTip
        id="remember_space"
        title="Track where things are"
        description="Note where things are kept, and get a nudge about ones you haven't checked in a while."
      />
      {children}
    </div>
  );
}
