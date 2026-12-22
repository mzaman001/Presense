import { LandStars } from "./Landscape";
import { PageSky } from "./PageSky";
import {
  LIST_PHONE,
  LIST_WIDE,
  THREAD_PHONE,
  THREAD_WIDE,
  type LakeDrawing,
} from "./think-drawings";

function Lake({ id, drawing }: { id: string; drawing: LakeDrawing }) {
  const { width, height, left, shore, ridges, tops, sun, boat } = drawing;
  // From the drawing's own left edge.
  const at = (x: number) => x - left;
  return (
    <div className="think-lake" data-size={id} style={{ width, height }}>
      <div
        className="land-sun"
        style={{
          width: sun.d,
          height: sun.d,
          left: at(sun.x) - sun.d / 2,
          top: sun.y - sun.d / 2,
        }}
      />
      <div className="think-water" style={{ top: shore }} />
      <svg
        viewBox={`${left} 0 ${width} ${height}`}
        width={width}
        height={height}
      >
        {ridges.map((d, i) => (
          <g key={i} className="land-depth" data-depth={i}>
            <defs>
              <linearGradient
                id={`think-${id}-${i}`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                x2="0"
                y1={tops[i]}
                y2={shore}
              >
                <stop className="land-ridge-top" />
                <stop className="land-ridge-foot" offset="1" />
              </linearGradient>
            </defs>
            <path d={d} fill={`url(#think-${id}-${i})`} />
            {/* The same hill, upside down in the water and a little shorter. */}
            <path
              className="think-mirror"
              d={d}
              fill={`url(#think-${id}-${i})`}
              transform={`matrix(1 0 0 -0.62 0 ${shore * 1.62})`}
            />
          </g>
        ))}
        <path className="think-ripples" d={drawing.water} />
      </svg>
      {/* What moves is a small box of its own, so nothing is redrawn. */}
      {drawing.glints.map((d, i) => (
        <div
          key={i}
          className="think-glint"
          data-set={i}
          style={{ left: at(sun.x) - 70, top: shore }}
        >
          <svg width="140" height={height - shore}>
            <path d={d} />
          </svg>
        </div>
      ))}
      <div className="think-boat" style={{ left: at(boat.x), top: boat.y }}>
        <svg viewBox="-30 -24 64 46" width="64" height="46">
          <path d="M-24 0q24 8 48 0l-8 9.5h-31z" />
          <path d="M-3 2q-3-13 2-15q6 1 5 15z" />
          <circle cx="-.5" cy="-16" r="3.6" />
          <path className="think-oar" d="M2-7L22 9" />
          <path className="think-wake" d="M-21 13h34M-10 17h27" />
        </svg>
      </div>
    </div>
  );
}

/**
 * The lake behind Think: the ink hills as a far shore, the sun on the water
 * and someone out in a boat. It stands lower over a thread, where the words
 * come first.
 */
export function ThinkLand({ thread = false }: { thread?: boolean }) {
  return (
    <PageSky place={thread ? "thread" : "think"}>
      <LandStars />
      <Lake id="phone" drawing={thread ? THREAD_PHONE : LIST_PHONE} />
      <Lake id="wide" drawing={thread ? THREAD_WIDE : LIST_WIDE} />
      <div className="land-ground" />
    </PageSky>
  );
}
