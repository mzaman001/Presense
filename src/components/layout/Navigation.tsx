"use client";

import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutGroup, m, useReducedMotion } from "framer-motion";
import {
  Settings,
  Search,
  Plus,
  Sunrise,
  CheckCircle2,
  Moon,
  Timer,
  Trash2,
  CircleAlert,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { navItems, isNavActive } from "@/lib/nav-config";
import { Avatar, chosenAvatarColor } from "@/components/ui/Avatar";
import { BrandMark } from "@/components/ui/BrandMark";
import { useInboxCount } from "@/hooks/useInboxCount";
import { useHaptics } from "@/hooks/useHaptics";
import { getRitualDecision, toDateKey } from "@/lib/rituals";
import { preloadRitualOverlay } from "@/components/layout/RitualOverlayDynamic";

function NavRow({
  label,
  icon: Icon,
  href,
  onClick,
  active,
  capture,
  disabled,
  badge,
  reducedMotion,
  accessibleLabel,
  due,
  onIntent,
}: {
  accessibleLabel?: string;
  /** Hover or focus on a button row: warm whatever its click will open. */
  onIntent?: () => void;
  /** Something is waiting on this row (e.g. today's plan): dot + brighter. */
  due?: boolean;
  label: string;
  icon: LucideIcon;
  href?: string;
  onClick?: () => void;
  active?: boolean;
  capture?: boolean;
  disabled?: boolean;
  badge?: React.ReactNode;
  reducedMotion?: boolean;
}) {
  const content = (
    <>
      {active && (
        <m.span
          layoutId="sidebar-active"
          aria-hidden
          className="sidebar-active-indicator"
          transition={
            reducedMotion
              ? { duration: 0 }
              : { type: "spring", stiffness: 420, damping: 42 }
          }
        />
      )}
      <span className="sidebar-icon">
        <Icon size={20} strokeWidth={active || due ? 2 : 1.6} aria-hidden />
        {due && <span className="sidebar-due-dot" aria-hidden />}
      </span>
      <span className="sidebar-label text-body font-medium">{label}</span>
      {badge}
    </>
  );
  const className = cn(
    "sidebar-link",
    capture && "sidebar-capture",
    active && "is-active",
    due && "is-due",
  );
  const element = href ? (
    <Link
      href={href}
      aria-label={accessibleLabel ?? label}
      aria-current={active ? "page" : undefined}
      // One opened rarely isn't fetched with every page, only on intent.
      prefetch={onIntent ? false : undefined}
      onPointerEnter={onIntent}
      onFocus={onIntent}
      className={className}
    >
      {content}
    </Link>
  ) : (
    <button
      type="button"
      aria-label={accessibleLabel ?? label}
      data-due={due ? "true" : undefined}
      disabled={disabled}
      onClick={onClick}
      onPointerEnter={onIntent}
      onFocus={onIntent}
      className={className}
    >
      {content}
    </button>
  );
  // No tooltip: the rail expands on hover and focus and shows every label.
  return element;
}

function SidebarRitual() {
  const settings = useAppStore((s) => s.userSettings);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const update = () => setNow(new Date());
    const initial = setTimeout(update, 0);
    const interval = setInterval(update, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") update();
    };
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  const decision = now
    ? getRitualDecision({
        now,
        nudgeTime: settings.nudge_time || null,
        shutdownTime: settings.shutdown_time || null,
        lastMorningDate: settings.last_ritual_date || null,
        lastEveningDate: settings.last_evening_ritual_date || null,
      })
    : null;
  const kind =
    decision?.kind === "morning" || decision?.kind === "evening"
      ? decision.kind
      : null;
  const completed = decision?.reason === "evening_completed";
  // "Not due" is not "done": before the nudge time or after the morning
  // window closes, an unplanned day still reads as unplanned (Home agrees).
  const notPlanned =
    decision?.reason === "before_morning_window" ||
    decision?.reason === "morning_window_missed";
  const label = !now
    ? "Daily planning"
    : kind === "evening"
      ? "Evening review"
      : kind === "morning"
        ? "Plan my day"
        : completed
          ? "All done"
          : notPlanned && settings.last_ritual_date !== toDateKey(now)
            ? "Plan my day"
            : "Day planned";
  return (
    <NavRow
      label={label}
      accessibleLabel={kind ? `${label}, due now` : undefined}
      due={Boolean(kind)}
      icon={
        kind === "evening" ? Moon : kind === "morning" ? Sunrise : CheckCircle2
      }
      onIntent={preloadRitualOverlay}
      onClick={() => {
        if (useAppStore.getState().activeRitual) return;
        if (kind) {
          useAppStore.getState().setActiveRitual(kind);
        } else if (now) {
          useAppStore.getState().setActiveRitual("morning");
        }
      }}
    />
  );
}

const neverChanges = () => () => {};
const isMac = () => /Mac/.test(navigator.platform);

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const settings = useAppStore((s) => s.userSettings);
  const systemReducedMotion = useReducedMotion();
  const reducedMotion = Boolean(systemReducedMotion || settings.reduce_motion);
  const inbox = useInboxCount();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimer = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  const mac = useSyncExternalStore(neverChanges, isMac, () => false);
  const expanded = hovered || focused;
  const email = typeof settings.email === "string" ? settings.email : "";
  const displayName = settings.display_name || email || "Presense User";
  const shared = { reducedMotion };
  const warmSettings = () => router.prefetch("/settings");

  return (
    <LayoutGroup id="desktop-navigation">
      <aside
        aria-label="Main navigation"
        data-expanded={String(expanded)}
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse") return;
          clearTimer();
          timer.current = setTimeout(() => {
            timer.current = null;
            setHovered(true);
          }, 100);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== "mouse") return;
          clearTimer();
          timer.current = setTimeout(() => {
            timer.current = null;
            setHovered(false);
          }, 250);
        }}
        onPointerCancel={() => {
          clearTimer();
          setHovered(false);
        }}
        onFocusCapture={() => setFocused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setFocused(false);
        }}
        className="sidebar fixed inset-y-0 start-0 z-40 hidden h-dvh flex-col md:flex"
      >
        <div className="sidebar-header">
          <span className="sidebar-icon text-[var(--text-1)]">
            <BrandMark size={26} />
          </span>
          <span className="sidebar-label wordmark">Presense</span>
        </div>
        <div className="sidebar-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
          <NavRow
            {...shared}
            label="Quick Capture"
            icon={Plus}
            capture
            onClick={() => useAppStore.getState().setCaptureModalOpen(true)}
            badge={
              <kbd
                className="sidebar-shortcut sidebar-capture-kbd"
                data-key="C"
                aria-hidden
              />
            }
          />
          {/* Daily planning is an action, not a place: it sits with Quick
              Capture, above the Spaces list. */}
          <SidebarRitual />
          <nav aria-label="Destinations" id="sidebar-content">
            <div className="sidebar-section">
              <span className="sidebar-label">Spaces</span>
            </div>
            {navItems.map((item) => (
              <div key={item.href} className="relative">
                <NavRow
                  {...shared}
                  label={item.label}
                  accessibleLabel={
                    item.href === "/inbox"
                      ? inbox.isError
                        ? "Inbox, count unavailable"
                        : inbox.data === undefined
                          ? "Inbox, count loading"
                          : `Inbox, ${inbox.data} ${inbox.data === 1 ? "item" : "items"}`
                      : undefined
                  }
                  icon={item.icon}
                  href={item.href}
                  active={isNavActive(pathname, item.href)}
                  badge={
                    item.href === "/inbox" &&
                    !inbox.isError &&
                    inbox.data !== undefined &&
                    inbox.data > 0 ? (
                      <span
                        className="sidebar-count"
                        aria-label={`${inbox.data} items in Inbox`}
                      >
                        {inbox.data > 9 ? "9+" : inbox.data}
                      </span>
                    ) : undefined
                  }
                />
              </div>
            ))}
            {inbox.isError && (
              <NavRow
                {...shared}
                label="Retry inbox count"
                icon={CircleAlert}
                onClick={() => void inbox.refetch()}
              />
            )}
          </nav>
          <div className="sidebar-tools">
            <div className="sidebar-section">
              <span className="sidebar-label">Tools</span>
            </div>
            <NavRow
              {...shared}
              label="Search"
              icon={Search}
              onClick={() => useAppStore.getState().setSearchModalOpen(true)}
              badge={
                <span
                  className="sidebar-shortcut text-caption"
                  data-key={mac ? "⌘K" : "Ctrl K"}
                  aria-hidden
                />
              }
            />
            <NavRow
              {...shared}
              label="Focus Timer"
              icon={Timer}
              onClick={() =>
                useAppStore
                  .getState()
                  .setActiveTimer({ taskTitle: "Focus Session" })
              }
            />
            <NavRow
              {...shared}
              label="Trash"
              icon={Trash2}
              href="/trash"
              active={isNavActive(pathname, "/trash")}
            />
            <NavRow
              {...shared}
              label="Settings"
              icon={Settings}
              href="/settings"
              active={isNavActive(pathname, "/settings")}
              onIntent={warmSettings}
            />
          </div>
        </div>
        <Link
          href="/settings?section=account"
          prefetch={false}
          className="sidebar-account"
          onPointerEnter={warmSettings}
          onFocus={warmSettings}
        >
          <span className="sidebar-icon" aria-hidden>
            <Avatar
              name={displayName}
              color={chosenAvatarColor(settings.avatar_color)}
              size="sm"
            />
          </span>
          <span className="sidebar-label min-w-0 flex-1 text-start">
            <span className="text-body block truncate font-medium">
              {displayName}
            </span>{" "}
            <span className="text-caption block truncate text-[var(--text-3)]">
              {settings.display_name && email ? (
                <>
                  {email} <span className="sr-only">Account settings</span>
                </>
              ) : (
                "Account settings"
              )}
            </span>
          </span>
          <ChevronRight
            size={16}
            className="sidebar-shortcut shrink-0 text-[var(--text-3)]"
            aria-hidden
          />
        </Link>
      </aside>
    </LayoutGroup>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  const haptics = useHaptics();
  const items = navItems.filter((item) => item.bottom);
  // Capture sits in the true centre: split the tabs evenly around it.
  const half = Math.ceil(items.length / 2);
  const cols = items.length + 1;
  const activeIndex = items.findIndex((item) =>
    isNavActive(pathname, item.href),
  );
  const slot =
    activeIndex < 0 ? -1 : activeIndex < half ? activeIndex : activeIndex + 1;

  const renderTab = (item: (typeof items)[number]) => {
    const active = isNavActive(pathname, item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        className="dock-tab"
        aria-current={active ? "page" : undefined}
        onClick={() => {
          if (!active) haptics.selection();
        }}
      >
        <item.icon size={21} strokeWidth={active ? 2 : 1.6} aria-hidden />
        <span>{item.label}</span>
      </Link>
    );
  };

  return (
    <nav
      aria-label="Mobile navigation"
      className="dock md:hidden"
      style={{ "--dock-cols": cols } as React.CSSProperties}
    >
      <div className="dock-inner">
        {slot >= 0 && (
          <span
            aria-hidden
            className="dock-indicator"
            style={{ transform: `translateX(${slot * 100}%)` }}
          />
        )}
        {items.slice(0, half).map(renderTab)}
        <button
          type="button"
          aria-label="Quick Capture"
          className="dock-capture"
          onClick={() => {
            haptics.light();
            useAppStore.getState().setCaptureModalOpen(true);
          }}
        >
          <span>
            <Plus size={22} strokeWidth={2.2} aria-hidden />
          </span>
        </button>
        {items.slice(half).map(renderTab)}
      </div>
    </nav>
  );
}
