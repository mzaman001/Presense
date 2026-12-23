import {
  Bell,
  Download,
  Palette,
  Sunrise,
  Tag,
  Timer,
  User,
} from "lucide-react";

export const SECTIONS = [
  {
    id: "account",
    label: "Account",
    icon: User,
    color: "var(--cat-work)",
    about: "Name, timezone, sign out",
    lede: "Your name, your time, and the way out.",
  },
  {
    id: "appearance",
    label: "Appearance",
    icon: Palette,
    color: "var(--cat-health)",
    about: "Theme and motion",
    lede: "Pick a sky. System follows your device.",
  },
  {
    id: "ritual",
    label: "Daily ritual",
    icon: Sunrise,
    color: "var(--cat-errand)",
    about: "Morning, evening, capacity",
    lede: "Where your day starts and ends.",
  },
  {
    id: "reminders",
    label: "Reminders",
    icon: Bell,
    color: "var(--cat-study)",
    about: "On this device",
    lede: "Only what you asked for, only when you said.",
  },
  {
    id: "focus",
    label: "Focus",
    icon: Timer,
    color: "var(--cat-personal)",
    about: "Session and break lengths",
    lede: "The shape of one round.",
  },
  {
    id: "tasks",
    label: "Tasks",
    icon: Tag,
    color: "var(--cat-work)",
    about: "Your categories",
    lede: "Colours show up on every task and in the calendar.",
  },
  {
    id: "data",
    label: "Data",
    icon: Download,
    color: "var(--cat-study)",
    about: "Export and clean up",
    lede: "It’s yours. Take it, or tidy it.",
  },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

/** The section named in the address, or undefined for the list. */
export function sectionFrom(value: string | null | undefined) {
  return SECTIONS.find((s) => s.id === value);
}
