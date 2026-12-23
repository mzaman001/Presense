"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type MouseEvent,
} from "react";
import { useSearchParams } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useSavedSettings, type SavedSettings } from "@/hooks/useSavedSettings";
import { AccountSection } from "./AccountSection";
import { AppearanceSection } from "./AppearanceSection";
import { DataSection } from "./DataSection";
import { FocusSection } from "./FocusSection";
import { RemindersSection } from "./RemindersSection";
import { RitualSection } from "./RitualSection";
import { SettingsLoading } from "./SettingsLoading";
import { SECTIONS, sectionFrom, type SectionId } from "./sections";
import { TasksSection } from "./TasksSection";

const BODIES: Record<SectionId, ComponentType<SavedSettings>> = {
  account: AccountSection,
  appearance: AppearanceSection,
  ritual: RitualSection,
  reminders: RemindersSection,
  focus: FocusSection,
  tasks: TasksSection,
  data: DataSection,
};

/** A plain left click; anything else (a new tab) is the browser's. */
const isPlainClick = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * The list of sections and the open one. On a computer they sit side by
 * side; on a phone the address decides which shows: /settings is the list,
 * /settings?section=focus a section, so Back works as it does everywhere.
 * Switching never asks the server: the address changes in place.
 */
export function SettingsView() {
  const saved = useSavedSettings();
  const opened = sectionFrom(useSearchParams().get("section"));
  const section = opened ?? SECTIONS[0];
  const Body = BODIES[section.id];

  // The first section is simply there; only a switch moves.
  const [first] = useState(section.id);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLElement>(null);
  // Whether the list is one step back in the history.
  const fromList = useRef(false);
  const before = useRef(opened?.id);

  // On a phone one replaces the other, so the focus follows.
  useEffect(() => {
    const previous = before.current;
    before.current = opened?.id;
    if (previous === opened?.id) return;
    if (!window.matchMedia("(max-width: 767px)").matches) return;
    if (opened) {
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    } else {
      fromList.current = false;
      list.current
        ?.querySelector<HTMLElement>(`[data-section="${previous}"]`)
        ?.focus({ preventScroll: true });
    }
  }, [opened]);

  const show = (e: MouseEvent, id: SectionId) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    if (id === opened?.id) return;
    const url = `/settings?section=${id}`;
    // One step back leaves Settings, however many sections were looked at.
    if (opened) window.history.replaceState(null, "", url);
    else {
      fromList.current = true;
      window.history.pushState(null, "", url);
    }
  };

  const showList = (e: MouseEvent) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    if (fromList.current) window.history.back();
    else window.history.replaceState(null, "", "/settings");
  };

  // The layout seeds the store with the row, so this is a rare first load.
  if (Object.keys(saved.settings).length === 0) return <SettingsLoading />;

  return (
    <div className="settings-page" data-open={opened ? "section" : "list"}>
      <nav ref={list} aria-label="Settings sections" className="settings-list">
        {SECTIONS.map(({ id, label, icon: Icon, color, about }) => (
          <a
            key={id}
            href={`/settings?section=${id}`}
            data-section={id}
            aria-current={section.id === id ? "page" : undefined}
            onClick={(e) => show(e, id)}
            style={{ "--k": color } as CSSProperties}
          >
            <span aria-hidden="true" className="settings-list-icon">
              <Icon />
            </span>
            <span className="min-w-0 flex-1">
              <b>{label}</b>
              <small>{about}</small>
            </span>
            <ChevronRight aria-hidden="true" className="settings-list-go" />
          </a>
        ))}
      </nav>

      <div
        key={section.id}
        className="settings-section"
        data-switched={section.id !== first}
      >
        <a href="/settings" onClick={showList} className="settings-back">
          <ChevronLeft aria-hidden="true" />
          All settings
        </a>
        <header>
          <div className="flex items-baseline justify-between gap-4">
            <h2 ref={heading} tabIndex={-1} className="font-heading">
              {section.label}
            </h2>
            {/* Silent until there is something to say, then brief. */}
            <span role="status" className="settings-saved">
              {saved.status === "saving" && (
                <>
                  <Loader2 aria-hidden="true" className="animate-spin" />
                  Saving
                </>
              )}
              {saved.status === "saved" && (
                <>
                  <Check aria-hidden="true" />
                  Saved
                </>
              )}
            </span>
          </div>
          <p>{section.lede}</p>
        </header>
        <Body {...saved} />
      </div>
    </div>
  );
}
