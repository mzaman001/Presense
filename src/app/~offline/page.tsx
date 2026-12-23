import type { Metadata } from "next";
import { headers } from "next/headers";
import { buttonVariants } from "@/components/ui/button-variants";
import { Daybreak } from "@/components/ui/Daybreak";
import "./offline.css";

export const metadata: Metadata = { title: "Offline — Presense" };

/**
 * What the service worker shows, at the address that was asked for, when a
 * page can't be reached. Only this HTML, the stylesheets and the icons are
 * sure to be on the device (see serwist/[path]/route.ts), so nothing here
 * waits for a script file: "Try again" is a link to the same address, and
 * the page returns by itself through one inline line.
 */
export default async function OfflinePage() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <main className="daybreak-page offline" data-sky="morning">
      <Daybreak skies={["morning"]} />
      <div aria-hidden="true" className="offline-fog" data-of="morning">
        <div className="offline-bank" />
        <div className="offline-bank" />
        <div className="offline-veil" />
      </div>
      <h1>You’re offline.</h1>
      <p>
        Anything you captured is safe on this device, and is sent when you’re
        back.
      </p>
      <a
        href=""
        className={buttonVariants({
          variant: "primary",
          size: "panel",
          className: "offline-again mt-[26px] !h-12 !px-6",
        })}
      >
        Try again
      </a>
      <script
        nonce={nonce}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: `addEventListener("online",function(){location.reload()})`,
        }}
      />
    </main>
  );
}
