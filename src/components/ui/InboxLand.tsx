import { LandStars } from "./Landscape";
import { PageSky } from "./PageSky";
import { PHONE, WIDE, type WireDrawing } from "./inbox-drawings";

function Wire({ id, drawing }: { id: string; drawing: WireDrawing }) {
  const { width, height, left, ridges, tops, pole, trees, wire } = drawing;
  return (
    <div className="inbox-wire" data-size={id} style={{ width, height }}>
      <div className="land-sun" />
      <svg
        viewBox={`${left} 0 ${width} ${height}`}
        width={width}
        height={height}
      >
        {ridges.map((d, i) => (
          <g key={i} className="land-depth" data-depth={i}>
            <defs>
              <linearGradient
                id={`inbox-${id}-${i}`}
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
            <path d={d} fill={`url(#inbox-${id}-${i})`} />
            {/* The pole and the pines stand behind the middle hill. */}
            {i === 0 && <path className="inbox-pines" d={trees} />}
            {i === 0 && <path className="inbox-ink" d={pole} />}
          </g>
        ))}
        <path className="inbox-line" d={wire} />
      </svg>
    </div>
  );
}

/**
 * The hills behind Inbox, with a wire that runs past both edges of the
 * screen. Drawn on the server as plain SVG and never moves; the birds on it
 * are the unsorted thoughts (InboxBirds).
 */
export function InboxLand() {
  return (
    <PageSky place="inbox">
      <LandStars />
      <Wire id="phone" drawing={PHONE} />
      <Wire id="wide" drawing={WIDE} />
      <div className="land-ground" />
    </PageSky>
  );
}
