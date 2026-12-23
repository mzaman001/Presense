import type { CSSProperties } from "react";
import { LandStars } from "./Landscape";
import { PageSky } from "./PageSky";
import { Hills } from "./PlaceLand";
import { TRASH_PHONE, TRASH_WIDE } from "./place-drawings";
import { BRANCH } from "./trash-drawings";

const LEAF = "M0 5C4 1 11 0 17 5C11 10 4 9 0 5Z";

/** Leaves that never fall: where on the branch, which way, how large. */
const HOLDING = [
  [100, 34, 70, 0.62],
  [91, 0.5, 205, 0.6],
  [61, 72, 150, 0.62],
  [139, 47, 120, 0.55],
  [168, 13, 60, 0.58],
] as const;

/**
 * Leaves that let go in turn: x and y on the branch, which way they hang,
 * how long until the first fall and how long one round takes, in seconds.
 * Rounds of different lengths keep them from falling together.
 */
const FALLING = [
  [20, 55, 160, 2, 17],
  [74, 86, 110, 5.5, 21],
  [159, 55, 65, 9, 19],
  [84, 8, 190, 12.5, 23],
] as const;

/**
 * The hills behind Trash under a bare branch that reaches in from the edge
 * of the screen. Drawn on the server; only the four leaves that fall move,
 * each a small box of its own, so nothing is drawn again.
 */
export function TrashLand() {
  return (
    <PageSky place="trash">
      <LandStars />
      <Hills id="trash" size="phone" drawing={TRASH_PHONE} />
      <Hills id="trash" size="wide" drawing={TRASH_WIDE} />
      <div className="land-ground" />
      <div className="trash-branch">
        <svg viewBox={`0 0 ${BRANCH.width} ${BRANCH.height}`}>
          <path d={BRANCH.path} />
          {HOLDING.map(([x, y, turn, size]) => (
            <path
              key={x}
              className="trash-leaf"
              d={LEAF}
              transform={`translate(${x} ${y}) rotate(${turn}) scale(${size}) translate(0 -5)`}
            />
          ))}
        </svg>
        {FALLING.map(([x, y, turn, wait, round]) => (
          <div
            key={x}
            className="trash-fall"
            style={
              {
                left: `${(x / BRANCH.width) * 100}%`,
                top: `${(y / BRANCH.height) * 100}%`,
                "--turn": `${turn}deg`,
                "--wait": `${wait}s`,
                "--round": `${round}s`,
              } as CSSProperties
            }
          >
            <svg viewBox="0 0 17 10">
              <path className="trash-leaf" d={LEAF} />
            </svg>
          </div>
        ))}
      </div>
    </PageSky>
  );
}
