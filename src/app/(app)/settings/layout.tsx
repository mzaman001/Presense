import type { ReactNode } from "react";
import { SettingsLand } from "@/components/ui/PlaceLand";
import "./settings.css";

/** The scene and the title paint first and stay put between sections. */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative">
      <SettingsLand />
      <h1 className="home-title font-heading text-[var(--text-1)]">Settings</h1>
      {children}
    </div>
  );
}
