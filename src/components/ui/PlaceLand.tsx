import type { ReactNode } from "react";
import { LandStars } from "./Landscape";
import { PageSky } from "./PageSky";
import {
  REMEMBER_PHONE,
  REMEMBER_WIDE,
  SETTINGS_PHONE,
  SETTINGS_WIDE,
  type HillsDrawing,
  type PlaceDrawing,
} from "./place-drawings";

/** The sun over three hills, at one screen's size. */
export function Hills({
  id,
  size,
  drawing,
  standing,
  children,
}: {
  id: string;
  size: "phone" | "wide";
  drawing: HillsDrawing;
  /** Drawn behind the middle hill, so it grows out of the ground. */
  standing?: ReactNode;
  children?: ReactNode;
}) {
  const { width, height, left, ridges, tops, sun } = drawing;
  return (
    <div className="place-hills" data-size={size} style={{ width, height }}>
      <div
        className="land-sun"
        style={{
          width: sun.d,
          height: sun.d,
          left: sun.x - left - sun.d / 2,
          top: sun.y - sun.d / 2,
        }}
      />
      <svg
        viewBox={`${left} 0 ${width} ${height}`}
        width={width}
        height={height}
      >
        {ridges.map((d, i) => (
          <g key={i} className="land-depth" data-depth={i}>
            <defs>
              <linearGradient
                id={`${id}-${size}-${i}`}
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
            <path d={d} fill={`url(#${id}-${size}-${i})`} />
            {i === 0 && standing}
          </g>
        ))}
      </svg>
      {children}
    </div>
  );
}

/** The hills with a building and its pines on them. */
function Place({
  id,
  size,
  drawing,
  building,
  children,
}: {
  id: string;
  size: "phone" | "wide";
  drawing: PlaceDrawing;
  /** Drawn with the middle of its foot at 0,0. */
  building: ReactNode;
  /** What moves, from the building's foot. */
  children: ReactNode;
}) {
  const { left, at, pines } = drawing;
  return (
    <Hills
      id={id}
      size={size}
      drawing={drawing}
      standing={
        <g className="place-ink">
          <path d={pines} />
          <g transform={`translate(${at.x} ${at.y}) scale(${at.size})`}>
            {building}
          </g>
        </g>
      }
    >
      <div
        className="place-moves"
        style={{
          left: at.x - left,
          top: at.y,
          transform: `scale(${at.size})`,
        }}
      >
        {children}
      </div>
    </Hills>
  );
}

const house = (
  <>
    <path d="M9-42h7v14h-7zM-24 4v-27h48v27zM-31-21L0-45l31 24z" />
    <path className="place-light" d="M-15-16h11v10h-11z" />
    <path className="place-door" d="M5-16h9v20h-9z" />
  </>
);
const smoke = [0, 1].map((i) => (
  <div key={i} className="place-smoke">
    <svg width="20" height="26">
      <path d="M9 24q5-5 0-10t2-9" />
    </svg>
  </div>
));

/**
 * The hills behind Remember: a house among the pines, the light on and smoke
 * rising. Drawn on the server; only the two wisps of smoke move, each a small
 * box of its own, so nothing is drawn again.
 */
export function RememberLand() {
  return (
    <PageSky place="remember">
      <LandStars />
      <Place
        id="remember"
        size="phone"
        drawing={REMEMBER_PHONE}
        building={house}
      >
        {smoke}
      </Place>
      <Place id="remember" size="wide" drawing={REMEMBER_WIDE} building={house}>
        {smoke}
      </Place>
      <div className="land-ground" />
    </PageSky>
  );
}

const tower = (
  <>
    <path d="M-9 4L-5-44h10L9 4zM-8-43q8-12 16 0z" />
    <path className="place-light" d="M-2.5-26h5v7h-5z" />
  </>
);
const sails = (
  <div className="place-sails">
    <svg viewBox="-32 -78 64 64" width="64" height="64">
      <path d="M-1.5-46v-30h9v24h-6zM1.5-46v30h-9v-24h6zM0-47.5h30v9h-24v-6zM0-44.5h-30v-9h24v6z" />
    </svg>
  </div>
);

/** The hills behind Settings, with a windmill whose sails turn slowly. */
export function SettingsLand() {
  return (
    <PageSky place="settings">
      <LandStars />
      <Place
        id="settings"
        size="phone"
        drawing={SETTINGS_PHONE}
        building={tower}
      >
        {sails}
      </Place>
      <Place id="settings" size="wide" drawing={SETTINGS_WIDE} building={tower}>
        {sails}
      </Place>
      <div className="land-ground" />
    </PageSky>
  );
}
