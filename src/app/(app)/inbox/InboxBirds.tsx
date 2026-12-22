"use client";

import type { CSSProperties } from "react";
import { AnimatePresence, m } from "framer-motion";
import { PHONE_WIRE, WIDE_WIRE, perches } from "@/lib/inbox-perches";

const BIRD =
  "M0 0c3-5 9-5 11-1l5-1-4 4c-1 5-7 7-12 5l-6 3 3-6zM2.4 7h1.2v5.4H2.4zM5.4 7h1.2v5.4H5.4z";
/** Off up and to the right, over the pole. */
const AWAY = { x: 170, y: -160, opacity: 0 };

/**
 * One bird on the wire for each unsorted thought. Sorting a thought sends
 * its bird off; a new one, or an undo, flies in. Both wires' places are
 * set as variables and the stylesheet picks the one on screen.
 */
export function InboxBirds({ ids }: { ids: string[] }) {
  const wide = perches(ids.length, WIDE_WIRE);
  const phone = perches(ids.length, PHONE_WIRE);
  return (
    <div aria-hidden="true" className="inbox-birds">
      <div className="inbox-birds-wire">
        <AnimatePresence initial={false}>
          {ids.slice(0, wide.length).map((id, i) => (
            <m.div
              key={id}
              className="inbox-bird"
              data-crowd={i >= phone.length || undefined}
              initial={AWAY}
              animate={{ x: 0, y: 0, opacity: 1 }}
              exit={{
                ...AWAY,
                transition: {
                  duration: 1.1,
                  ease: [0.4, 0, 0.7, 0.6],
                  opacity: { duration: 0.4, delay: 0.7 },
                },
              }}
              transition={{ duration: 0.7, ease: [0.23, 1, 0.32, 1] }}
            >
              <div
                className="inbox-perch"
                style={
                  {
                    "--wx": `${wide[i].x}px`,
                    "--wy": `${wide[i].y}px`,
                    "--px": `${phone[i]?.x ?? 0}px`,
                    "--py": `${phone[i]?.y ?? 0}px`,
                  } as CSSProperties
                }
              >
                {/* The wrapper nods, not the <svg>: Chrome animates an <svg>
                    element on the main thread, every frame. */}
                <div className="inbox-nod" data-nods={i % 2 === 1 || undefined}>
                  <svg
                    viewBox="-8 -6 28 20"
                    data-turned={i % 3 === 1 || undefined}
                  >
                    <path d={BIRD} />
                  </svg>
                </div>
              </div>
            </m.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
