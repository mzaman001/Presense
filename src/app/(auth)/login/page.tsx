"use client";

import { useState, useSyncExternalStore } from "react";
import { Enso } from "@/components/ui/Enso";
import { AmbientBackground } from "@/components/layout/AmbientBackground";
import { startGoogleSignIn } from "./actions";
// Not ui/button: that merges classes through cn(), which would bring
// tailwind-merge (~8 KiB gz) into the one public page. These buttons add
// only non-conflicting classes, so plain variant classes are enough.
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { buttonVariants } from "@/components/ui/button-variants";

/** Google's own four-colour G, on white as its brand rules ask. */
function GoogleMark() {
  return (
    <span className="flex size-6 items-center justify-center rounded-full bg-[#fff]">
      <svg width="14" height="14" viewBox="0 0 48 48" aria-hidden="true">
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
    </span>
  );
}

const noSubscribe = () => () => {};
const readCallbackFailed = () =>
  new URLSearchParams(window.location.search).has("error");
const readAccountDeleted = () =>
  new URLSearchParams(window.location.search).has("deleted");

// Google is the only sign-in method. Email links were removed on 2026-10-02:
// Supabase's built-in mailer only delivers to the project's own team, so they
// never reached real users. Bringing them back needs custom SMTP first.
export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // /auth/callback sends failed sign-ins back here with ?error=auth_failed.
  // useSyncExternalStore reads the URL in the browser only (false on the
  // server), so hydration matches; useSearchParams would need a Suspense
  // boundary around this whole page.
  const callbackFailed = useSyncExternalStore(
    noSubscribe,
    readCallbackFailed,
    () => false,
  );
  // Settings → Delete account lands here once everything is gone.
  const accountDeleted = useSyncExternalStore(
    noSubscribe,
    readAccountDeleted,
    () => false,
  );
  const shownError =
    error ??
    (callbackFailed && !loading
      ? "Sign-in didn't complete. Please try again."
      : null);

  const handleGoogle = async () => {
    setLoading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("origin", window.location.origin);
      const result = await startGoogleSignIn(fd);
      if (result.error) {
        setError(result.error);
        setLoading(false);
      } else if (result.url) {
        window.location.href = result.url;
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to start Google sign-in",
      );
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-[var(--bg-base)] p-4">
      <AmbientBackground />
      {/* Centred card on the horizon light — flat, no blur */}
      <div
        className="relative w-full max-w-[400px] rounded-[var(--radius-xl)] p-6 sm:p-8"
        style={{
          background: "var(--surface-modal)",
          border: "0.5px solid var(--border-strong)",
          boxShadow: "var(--shadow-modal)",
        }}
      >
        {/* The ensō is painted in one stroke when the page opens, then the
            sun lands in it and everything rests (.enso-draw, globals.css).
            The text is never hidden while it plays, so it doesn't delay LCP. */}
        <div className="mb-7 flex flex-col items-center gap-3.5 text-[var(--text-1)]">
          <Enso
            size={96}
            draw
            dotClassName="text-[var(--accent)]"
            className="[--enso-delay:150ms]"
          />
          <span className="text-ui pl-[0.32em] font-medium tracking-[0.32em] text-[var(--text-3)] uppercase">
            Presense
          </span>
        </div>

        <div className="mb-7 text-center">
          <h1 className="font-heading mb-1 text-[length:var(--text-title-2xl)] font-medium tracking-[-0.01em] text-[var(--text-1)]">
            Sign in
          </h1>
          <p className="text-body" style={{ color: "var(--text-3)" }}>
            A quiet place for what&apos;s on your mind.
          </p>
        </div>

        <ButtonPrimitive
          data-slot="button"
          onClick={handleGoogle}
          disabled={loading}
          className={buttonVariants({
            variant: "primary",
            className: "w-full",
          })}
        >
          {loading ? <Enso size={16} spin /> : <GoogleMark />}
          Continue with Google
        </ButtonPrimitive>

        {/* India's DPDP Act treats under-18s as children (parental consent
            required), so Presense is 18+. Sign-in and sign-up are the same
            flow here, so this line covers new accounts too. */}
        <p className="text-meta mt-5 text-center text-[var(--text-3)]">
          By continuing, you confirm you&apos;re 18 or older and agree to the{" "}
          <a
            href="/terms"
            className="text-[var(--accent-text)] underline underline-offset-2"
          >
            Terms
          </a>{" "}
          and{" "}
          <a
            href="/privacy"
            className="text-[var(--accent-text)] underline underline-offset-2"
          >
            Privacy Policy
          </a>
          .
        </p>

        {accountDeleted && !shownError && (
          <p
            role="status"
            className="text-body mt-4 text-center text-[var(--text-2)]"
          >
            Your account has been deleted.
          </p>
        )}

        {shownError && (
          <p
            role="alert"
            className="text-body mt-4 rounded-[var(--radius-md)] p-3 text-center"
            style={{
              background: "var(--status-danger-dim)",
              border: "0.5px solid var(--status-danger-border)",
              color: "var(--status-danger)",
            }}
          >
            {shownError}
          </p>
        )}
      </div>
    </div>
  );
}
