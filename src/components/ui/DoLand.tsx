import type { CSSProperties } from "react";
import { PageSky } from "./PageSky";
import { PHONE, WIDE, type MountainDrawing } from "./do-drawings";

type Point = [number, number];

/** Which leg of the path lies on each ridge, back to front. */
const LEG_ON_RIDGE = [2, 1, 0];
const DOTS = [2, 2.7, 3.6];

const pathOf = (points: Point[]) =>
  `M${points.map(([x, y]) => `${x} ${y}`).join("L")}`;

const lengthOf = (points: Point[]) =>
  points
    .slice(1)
    .reduce(
      (sum, [x, y], i) => sum + Math.hypot(x - points[i][0], y - points[i][1]),
      0,
    );

function Mountain({ id, drawing }: { id: string; drawing: MountainDrawing }) {
  const { width, height, left, ridges, tops, summit, legs } = drawing;
  const lengths = legs.map(lengthOf);
  const total = lengths.reduce((a, b) => a + b, 0);
  // Each leg's share of the whole path: where it starts, and how much it is.
  const shares = lengths.map((length, i) => ({
    "--from": lengths.slice(0, i).reduce((a, b) => a + b, 0) / total,
    "--span": length / total,
  }));
  const wholePath = legs
    .map((leg) => pathOf(leg.map(([x, y]) => [+(x - left).toFixed(1), y])))
    .join("");
  return (
    <div
      className="do-mountain"
      data-size={id}
      style={
        {
          width,
          height,
          "--summit-x": `${summit[0] - left}px`,
          "--summit-y": `${summit[1]}px`,
        } as CSSProperties
      }
    >
      <div className="land-sun" />
      {ridges.map((d, i) => {
        const leg = LEG_ON_RIDGE[i];
        return (
          <div key={i} className="land-depth" data-depth={i}>
            <div className="land-ridge">
              <svg
                viewBox={`${left} 0 ${width} ${height}`}
                width={width}
                height={height}
              >
                <defs>
                  <linearGradient
                    id={`do-${id}-${i}`}
                    gradientUnits="userSpaceOnUse"
                    x1="0"
                    x2="0"
                    y1={tops[i]}
                    y2={height}
                  >
                    <stop className="land-ridge-top" />
                    <stop className="land-ridge-foot" offset="1" />
                  </linearGradient>
                </defs>
                {/* The path is drawn with its ridge, walked part included,
                    so nearer hills cover it where it winds behind them. */}
                <path d={d} fill={`url(#do-${id}-${i})`} />
                <path
                  className="do-trail"
                  d={pathOf(legs[leg])}
                  strokeWidth={DOTS[i]}
                  strokeDasharray={`.1 ${DOTS[i] * 2.7}`}
                />
                <path
                  className="do-trail do-trail-walked"
                  d={pathOf(legs[leg])}
                  pathLength={1}
                  strokeWidth={DOTS[i] + 0.4}
                  style={shares[leg] as CSSProperties}
                />
                {i === 0 && (
                  <path
                    className="do-trail"
                    d={`M${summit[0]} ${summit[1] + 3}v-31`}
                    strokeWidth="2.2"
                  />
                )}
              </svg>
              {i === 0 && (
                // The wrapper waves, not the <svg>: Chrome animates an <svg>
                // element on the main thread, every frame.
                <div className="do-flag">
                  <svg viewBox="0 0 30 28" width="30" height="28">
                    <path d="M1 8q8-4 13 0t11 1l-5 6 4 6q-7 2-12-1t-11 0z" />
                  </svg>
                </div>
              )}
            </div>
          </div>
        );
      })}
      <div
        className="do-marker"
        style={{ offsetPath: `path("${wholePath}")` }}
      />
    </div>
  );
}

/**
 * The mountain Do stands on, with a path up to the flag at its summit. Drawn
 * on the server as plain SVG; the browser gets no script for it. How far up
 * today has come is one number, --walk (0 to 1), which DoTrail sets.
 */
export function DoLand() {
  return (
    <PageSky place="do">
      <Mountain id="phone" drawing={PHONE} />
      <Mountain id="wide" drawing={WIDE} />
      <div className="land-ground" />
    </PageSky>
  );
}
