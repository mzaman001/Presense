// First, so that globals.css comes before the scene's styles: this file has
// no layout above it to load them, and the cascade layers follow that order.
import RootLayout, {
  metadata as rootMetadata,
  viewport as rootViewport,
} from "./layout";
import type { Metadata, Viewport } from "next";
import { buttonVariants } from "@/components/ui/button-variants";
import { Daybreak } from "@/components/ui/Daybreak";
import {
  DAYBREAK_PHONE,
  DAYBREAK_WIDE,
} from "@/components/ui/daybreak-drawings";
import "./global-not-found.css";

export const metadata: Metadata = {
  ...rootMetadata,
  title: "Page not found — Presense",
};
export const viewport: Viewport = rootViewport;

/** A signpost on the middle hill, against the sun. Its foot is at (60, 200). */
function Signpost() {
  return (
    <svg className="lost-sign" viewBox="0 0 120 200">
      <path d="M57 30l6 -1l2 171h-10z" />
      <path d="M48 47l52 -6l14 12l-11 16l-53 4z" />
      {/* Drawn level; the stylesheet hangs it from its nail. */}
      <path className="lost-board" d="M70 86l-50 0l-13 12l13 13l50 -1z" />
      {/* A small bird, looking down the road. */}
      <path d="M85 13l-6 -3c-2 -4 -8 -5 -11 -1c-3 5 -9 7 -14 11l-15 11l3 2l15 -6c6 4 15 3 19 -3c3 -4 3 -7 3 -9z" />
    </svg>
  );
}

/**
 * Every address no route answers. It is a document of its own (hence the
 * layout around it) and not `app/not-found.tsx`, because Next.js sends that
 * one along with every page of the app.
 */
export default function GlobalNotFound() {
  return (
    <RootLayout>
      <main
        className="daybreak-page lost"
        data-sky="rose"
        style={
          {
            "--dip-phone": `${DAYBREAK_PHONE.dip}px`,
            "--dip-wide": `${DAYBREAK_WIDE.dip}px`,
          } as React.CSSProperties
        }
      >
        <Daybreak skies={["rose"]} />
        <div aria-hidden="true" className="lost-scene" data-of="rose">
          <Signpost />
        </div>
        <h1>There’s no page here.</h1>
        <p>The link may be old, or the address mistyped.</p>
        {/* A full load, not <Link>: this document is outside the app's router,
            which would change the address and leave this screen up. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/"
          className={buttonVariants({
            variant: "primary",
            size: "panel",
            className: "mt-6 !h-12 !px-6",
          })}
        >
          Go home
        </a>
      </main>
    </RootLayout>
  );
}
