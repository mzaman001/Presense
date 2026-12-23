import { LandStars } from "@/components/ui/Landscape";
import {
  RITUAL_PHONE,
  RITUAL_WIDE,
  type RitualDrawing,
} from "./ritual-drawings";

/** Which sky fills the screen. Morning follows light and dark mode. */
export type RitualSky = "morning" | "evening" | "night";

function Hills({
  id,
  size,
  drawing,
}: {
  id: string;
  size: "phone" | "wide";
  drawing: RitualDrawing;
}) {
  const { width, height, left, ridges, tops } = drawing;
  return (
    <div className="ritual-hills" data-size={size} style={{ width }}>
      {ridges.map((d, i) => (
        // The wrapper moves, not the <svg>: Chrome runs an animation on an
        // <svg> element on the main thread, every frame.
        <div key={i} className="ritual-ridge" data-depth={i}>
          <svg
            viewBox={`${left} 0 ${width} ${height}`}
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient
                id={`${id}-${size}-${i}`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                x2="0"
                y1={tops[i]}
                y2={height}
              >
                <stop className="ritual-ridge-top" />
                <stop className="ritual-ridge-foot" offset="1" />
              </linearGradient>
            </defs>
            <path d={d} fill={`url(#${id}-${size}-${i})`} />
          </svg>
        </div>
      ))}
    </div>
  );
}

/**
 * The whole screen behind a ritual: a sky, the sun and three ink hills.
 * `sun` is its height, 0 (behind the hills) to 1 (fully up); it glides there.
 * Everything that moves is a transform or an opacity on its own layer.
 */
export function RitualScene({ sky, sun }: { sky: RitualSky; sun: number }) {
  const id = `ritual-${sky}`;
  return (
    <div
      aria-hidden="true"
      className="ritual-scene"
      data-scene={sky}
      style={{ "--sun": sun } as React.CSSProperties}
    >
      {sky === "night" && <LandStars />}
      <div className="ritual-sun">
        <div />
      </div>
      <Hills id={id} size="phone" drawing={RITUAL_PHONE} />
      <Hills id={id} size="wide" drawing={RITUAL_WIDE} />
    </div>
  );
}
