import type { ReactNode } from "react";
import { InboxLand } from "@/components/ui/InboxLand";

/**
 * The scene and the title live in the layout, so they paint with the first
 * bytes and stay put while the thoughts stream in underneath.
 */
export default function InboxLayout({ children }: { children: ReactNode }) {
  return (
    <div className="inbox-page relative">
      <InboxLand />
      <h1 className="home-title font-heading text-[var(--text-1)]">Inbox</h1>
      {children}
    </div>
  );
}
