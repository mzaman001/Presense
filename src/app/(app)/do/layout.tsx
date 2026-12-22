import type { ReactNode } from "react";
import { DoLand } from "@/components/ui/DoLand";

/**
 * The scene and the title live in the layout, so they paint with the first
 * bytes and stay put while the tasks stream in underneath.
 */
export default function DoLayout({ children }: { children: ReactNode }) {
  return (
    <div className="do-page relative">
      <DoLand />
      <h1 className="home-title font-heading text-[var(--text-1)]">Do</h1>
      {children}
    </div>
  );
}
