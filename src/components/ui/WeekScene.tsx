"use client";

import { useId, useMemo, type CSSProperties } from "react";
import { COLUMN, RANGE_HEIGHT, weekRange } from "@/lib/calendar-week";
import type { Sky } from "@/lib/sky";
import { LandStars } from "./Landscape";

/**
 * The sky of a page whose landscape is a week. It fills the .week-scene it
 * is in, from the top of the screen down to the foot of the range.
 */
export function WeekSky({ sky }: { sky: Sky }) {
  return (
    <div aria-hidden="true" className="land" data-place="week" data-sky={sky}>
      <LandStars />
    </div>
  );
}

/**
 * Seven days as one mountain range, each peak over its own column, running
 * off both sides of the screen. The sun stands behind today. One path and
 * no script while it's on screen; `columns` says where the columns start.
 */
export function WeekRange({
  sky,
  counts,
  today,
  columns,
  rise,
}: {
  sky: Sky;
  counts: number[];
  /** Today's column, or -1 when today isn't in it. */
  today: number;
  /** "hours": past the hour labels on wide screens. */
  columns?: "hours";
  /** A new value (another week) brings the range up again. */
  rise: string;
}) {
  const id = useId();
  const { path, peaks } = useMemo(() => weekRange(counts), [counts]);
  const width = COLUMN * counts.length;
  return (
    <div
      aria-hidden="true"
      // .land for its colours only: the range stands in the page's flow.
      className="land week-range"
      data-sky={sky}
      data-columns={columns}
    >
      <div key={rise} className="week-range-rise">
        {today >= 0 && (
          <div
            className="land-sun"
            style={
              {
                left: `${((today + 0.5) / counts.length) * 100}%`,
                "--peak": `${peaks[today]}px`,
              } as CSSProperties
            }
          />
        )}
        <svg
          viewBox={`0 0 ${width} ${RANGE_HEIGHT}`}
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient
              id={id}
              gradientUnits="userSpaceOnUse"
              x1="0"
              x2="0"
              y1={Math.min(...peaks)}
              y2={RANGE_HEIGHT}
            >
              <stop className="week-range-top" />
              <stop className="week-range-foot" offset="1" />
            </linearGradient>
          </defs>
          <path d={path} fill={`url(#${id})`} />
        </svg>
      </div>
    </div>
  );
}
