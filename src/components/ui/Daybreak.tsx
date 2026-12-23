import { LandStars } from "./Landscape";
import {
  DAYBREAK_PHONE,
  DAYBREAK_WIDE,
  type DaybreakDrawing,
} from "./daybreak-drawings";
import "./daybreak.css";

/** The skies of one morning, first light to full day. */
export const DAYBREAK_SKIES = ["dawn", "rose", "morning", "day"] as const;
export type DaybreakSky = (typeof DAYBREAK_SKIES)[number];

const SIZES = [
  ["phone", DAYBREAK_PHONE],
  ["wide", DAYBREAK_WIDE],
] as const;

/** The shapes, written once however many skies they are drawn in. */
function Shapes({ size, drawing }: { size: string; drawing: DaybreakDrawing }) {
  const [back, middle, front] = drawing.ridges;
  return (
    <defs>
      <path id={`db-${size}-0`} d={back} />
      <path id={`db-${size}-1`} d={middle} />
      <path id={`db-${size}-2`} d={front} />
      <path id={`db-${size}-pines`} d={drawing.pines} />
    </defs>
  );
}

function Hills({
  sky,
  size,
  drawing,
  first,
}: {
  sky: DaybreakSky;
  size: string;
  drawing: DaybreakDrawing;
  first: boolean;
}) {
  const { width, height, left, tops } = drawing;
  const id = `db-${sky}-${size}`;
  return (
    <svg
      className="daybreak-hills"
      data-size={size}
      width={width}
      height={height}
      viewBox={`${left} 0 ${width} ${height}`}
    >
      {first && <Shapes size={size} drawing={drawing} />}
      <defs>
        {tops.map((top, i) => (
          <linearGradient
            key={i}
            id={`${id}-${i}`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            x2="0"
            y1={top}
            y2={height}
          >
            <stop className="daybreak-top" data-depth={i} />
            <stop className="daybreak-foot" data-depth={i} offset="1" />
          </linearGradient>
        ))}
      </defs>
      <use href={`#db-${size}-0`} fill={`url(#${id}-0)`} />
      <use href={`#db-${size}-pines`} className="daybreak-pines" />
      <use href={`#db-${size}-1`} fill={`url(#${id}-1)`} />
      <use href={`#db-${size}-2`} fill={`url(#${id}-2)`} />
    </svg>
  );
}

/**
 * The whole screen behind Sign-in and Welcome: a sky, the sun on a level
 * horizon, and ink hills with a wood on them.
 *
 * Each sky is a finished picture laid over the one before it, so the day
 * brightens by fading one opacity in, and hills are never see-through. Which
 * are shown, and how high the sun stands, comes from the page around it
 * (`data-sky` and `--up`, see daybreak.css), so this renders on the server
 * and ships no script.
 */
export function Daybreak({
  skies = DAYBREAK_SKIES,
  sun = true,
}: {
  skies?: readonly DaybreakSky[];
  sun?: boolean;
}) {
  return (
    <div aria-hidden="true" className="daybreak">
      {skies.map((sky) => (
        <div key={sky} className="daybreak-sky" data-of={sky}>
          {sky === "dawn" && <LandStars />}
        </div>
      ))}
      {sun && <div className="daybreak-sun" />}
      {skies.map((sky, i) => (
        <div key={sky} className="daybreak-land" data-of={sky}>
          {SIZES.map(([size, drawing]) => (
            <Hills
              key={size}
              sky={sky}
              size={size}
              drawing={drawing}
              first={i === 0}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
