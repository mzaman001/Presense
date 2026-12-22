"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  m,
  AnimatePresence,
  useDragControls,
  useIsPresent,
} from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { useVisualViewport } from "@/hooks/useVisualViewport";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  backdropMotion,
  settleMotion,
  softSheetMotion,
  swipedSheetExit,
} from "@/lib/panel-motion";

interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  /** One quiet line under the title. */
  subtitle?: React.ReactNode;
  /** On wider screens, a tall panel on the right instead of a centred card. */
  side?: boolean;
  children: React.ReactNode;
  /** Pinned under the scrolling body (primary actions). */
  footer?: React.ReactNode;
  className?: string;
  /** Accessible name when there is no visible string title. */
  ariaLabel?: string;
}

/**
 * Bottom sheet on phones, centred card on wider screens (or a panel down the
 * right with `side`). One layout for all of them: title and close button,
 * a body of evenly spaced groups, actions pinned in the footer with the first
 * one on the left. The spacing is .panel-* in globals.css.
 *
 * Rendered into document.body. It used to render in place, inside <main>,
 * whose `relative z-10` creates a stacking context — so the sheet's own
 * z-index couldn't rise above the app shell and the mobile dock sat on top
 * of it, covering its Save button.
 */
export function Sheet({
  isOpen,
  onClose,
  title,
  subtitle,
  side = false,
  children,
  footer,
  className,
  ariaLabel,
}: SheetProps) {
  const dialogRef = useDialogFocus(isOpen);
  const vp = useVisualViewport();
  const dragControls = useDragControls();
  const [mounted, setMounted] = useState(false);
  // False while a parent AnimatePresence is removing the component that
  // renders this sheet; the sheet then closes like it does for isOpen=false.
  const isPresent = useIsPresent();
  useBodyScrollLock(isOpen);
  // A bottom sheet on phones rises a little and fades in; the centred card
  // on wider screens settles into place (src/lib/panel-motion.ts).
  const isWide = useMediaQuery("(min-width: 768px)");
  const motion = isWide ? settleMotion : softSheetMotion;
  // Swiped down: the exit keeps going the way the finger went, instead of
  // the short sink, which would pull a far-dragged sheet back up.
  const [swiped, setSwiped] = useState(false);
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setSwiped(false);
  }

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  // Lift the sheet above the on-screen keyboard on phones.
  const keyboardOffset =
    typeof window !== "undefined" && window.visualViewport
      ? Math.max(
          0,
          (window.innerHeight || 0) -
            (vp.height || 0) -
            (window.visualViewport.offsetTop || 0),
        )
      : 0;

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      // A menu or confirm inside the sheet claims its own Escape.
      if (e.key === "Escape" && isOpen && !e.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose]);

  if (!mounted) return null;

  // `propagate`: when a parent AnimatePresence removes the component that
  // renders this sheet (DynamicModals does on close), the sheet still plays
  // its exit instead of vanishing with its parent.
  return createPortal(
    <AnimatePresence propagate>
      {isOpen && isPresent && (
        <>
          <m.div
            {...backdropMotion}
            onClick={onClose}
            className="fixed inset-0 z-[100] bg-[var(--bg-overlay)]"
          />

          <div
            className={cn(
              "pointer-events-none fixed inset-0 z-[100] flex flex-col justify-end",
              side
                ? "md:items-end md:p-3"
                : "md:items-center md:justify-center md:p-6",
            )}
            style={{ paddingBottom: `${keyboardOffset}px` }}
          >
            <m.div
              ref={dialogRef}
              drag="y"
              dragControls={dragControls}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.4 }}
              onDragEnd={(e, info) => {
                if (info.offset.y > 100 || info.velocity.y > 500) {
                  setSwiped(true);
                  onClose();
                }
              }}
              initial={motion.initial}
              animate={motion.animate}
              exit={swiped ? swipedSheetExit : motion.exit}
              className={cn(
                "panel pointer-events-auto",
                side && "panel-side",
                className,
              )}
              role="dialog"
              aria-modal="true"
              aria-label={typeof title === "string" ? title : ariaLabel}
            >
              {/* Drag handle: the only element that starts swipe-to-dismiss */}
              <div
                className="flex h-6 w-full shrink-0 cursor-grab touch-none justify-center pt-2.5 active:cursor-grabbing md:hidden"
                onPointerDown={(e) => dragControls.start(e)}
              >
                <div className="h-1 w-9 rounded-full bg-[var(--border-strong)]" />
              </div>

              {title && (
                <div className="panel-head">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-heading text-[var(--text-1)]">
                      {title}
                    </h2>
                    {subtitle && <p>{subtitle}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close"
                    className="panel-close"
                  >
                    <X aria-hidden="true" className="size-[21px]" />
                  </button>
                </div>
              )}

              <div className={cn("panel-body", !footer && "panel-body-last")}>
                {children}
              </div>

              {footer && <div className="panel-foot">{footer}</div>}
            </m.div>
          </div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}
