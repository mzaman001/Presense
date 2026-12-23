"use client";

import { useState, useSyncExternalStore } from "react";
import { Enso } from "@/components/ui/Enso";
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
    <main className="login">
      {/* Painted in one stroke when the page opens, then the sun lands in it
          (.enso-draw, globals.css). The words are never hidden while it
          plays, so it doesn't delay LCP. */}
      <Enso size={220} draw className="login-enso" />
      <h1>Presense</h1>
      <p className="mt-2">A quiet place for what&apos;s on your mind.</p>

      <ButtonPrimitive
        data-slot="button"
        onClick={handleGoogle}
        disabled={loading}
        className={buttonVariants({
          variant: "primary",
          size: null,
          className: "login-go gap-2.5 font-medium",
        })}
      >
        {loading ? <Enso size={18} spin /> : <GoogleMark />}
        Continue with Google
      </ButtonPrimitive>

      {shownError ? (
        <p role="alert" className="login-note">
          {shownError}
        </p>
      ) : (
        accountDeleted && (
          <p role="status" className="login-note">
            Your account has been deleted.
          </p>
        )
      )}

      {/* India's DPDP Act treats under-18s as children (parental consent
          required), so Presense is 18+. Sign-in and sign-up are the same
          flow here, so this line covers new accounts too. */}
      <p className="login-terms">
        By continuing, you confirm you&apos;re 18 or older and agree to the{" "}
        <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.
      </p>
    </main>
  );
}
