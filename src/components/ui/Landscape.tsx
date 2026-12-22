import type { CSSProperties } from "react";
import type { Sky } from "@/lib/sky";
import { RIDGES } from "./landscape-ridges";

const STARS =
  "M90 40h0M210 112h0M330 28h0M452 84h0M540 150h0M655 46h0M760 98h0M842 22h0M930 132h0M1024 60h0M1130 104h0M1222 34h0M1290 158h0M1384 76h0M1466 124h0M1540 30h0M150 176h0M396 140h0M704 170h0M1080 182h0";

/** Shown at night, in dark mode only. */
export function LandStars() {
  return (
    <svg
      className="land-stars"
      viewBox="0 0 1600 240"
      preserveAspectRatio="xMidYMin slice"
    >
      <path d={STARS} />
    </svg>
  );
}

/**
 * The place Presense happens in: a sky, the app's sun, and three ink ridges.
 * On Home it runs behind the greeting and follows the time of day; in the
 * focus timer it fills the screen and the sun sinks as the session runs.
 *
 * Static SVG and CSS only (`.land` in globals.css): no filter, no canvas, no
 * script. Everything that moves is a transform on its own layer. Colours are
 * the --land-* tokens, set per sky and per light/dark mode.
 */
export function Landscape({
  place,
  sky,
  sun,
}: {
  place: "home" | "timer";
  sky: Sky;
  /** Timer only. Height of the sun: 1 is high, 0 has set behind the hills. */
  sun?: number;
}) {
  return (
    <div
      aria-hidden="true"
      className="land"
      data-place={place}
      data-sky={sky}
      style={
        sun === undefined
          ? undefined
          : ({
              "--sun": Math.min(1, Math.max(0, sun)).toFixed(4),
            } as CSSProperties)
      }
    >
      <LandStars />
      <div className="land-sun" />
      {place === "home" && (
        // The wrapper flies, not the <svg>: Chrome runs an animation on an
        // <svg> element on the main thread, every frame.
        <div className="land-birds">
          <svg viewBox="0 0 60 26">
            <path d="M2 12q5-6 8 0q4-6 8 0M24 6q5-6 8 0q4-6 8 0M40 18q4-5 6 0q3-5 6 0" />
          </svg>
        </div>
      )}
      {RIDGES.map((d, i) => (
        // The wrapper moves with the scroll, the ridge inside it on arrival.
        <div key={i} className="land-depth" data-depth={i}>
          <div className="land-ridge">
            <svg viewBox="0 0 1600 240" preserveAspectRatio="none">
              <defs>
                {/* Per place: both can be on screen while the timer opens. */}
                <linearGradient
                  id={`land-${place}-${i}`}
                  x1="0"
                  x2="0"
                  y1="0"
                  y2="1"
                >
                  <stop className="land-ridge-top" />
                  <stop className="land-ridge-foot" offset="1" />
                </linearGradient>
              </defs>
              <path d={d} fill={`url(#land-${place}-${i})`} />
            </svg>
          </div>
        </div>
      ))}
      <div className="land-ground" />
    </div>
  );
}
