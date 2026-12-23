import type { ReactNode } from "react";
import { TrashLand } from "@/components/ui/TrashLand";
import "./trash.css";

/** The scene and the title paint first; the list streams in underneath. */
export default function TrashLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative">
      <TrashLand />
      <h1 className="home-title font-heading text-[var(--text-1)]">Trash</h1>
      <p className="trash-lede">Kept for 30 days</p>
      {children}
    </div>
  );
}
