"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { buttonVariants } from "@/components/ui/button-variants";
import { applyDocumentTheme, type ColorMode } from "@/lib/theme";
import {
  CAPACITY_CHOICES,
  endFirstRun,
  formatClock,
  loadOnboardingStep,
  saveOnboardingStep,
  startFirstRun,
  toDbTime,
  type OnboardingPatch,
} from "@/lib/first-run";
import { saveOnboardingSettings, trackOnboardingEvent } from "./actions";

export interface OnboardingInitial {
  name: string;
  colorMode: ColorMode;
  morning: string;
  evening: string;
  capacityMinutes: number;
}

interface OnboardingWizardProps {
  initial: OnboardingInitial;
  /** The scene behind the questions, drawn on the server. */
  children?: React.ReactNode;
}

// 1 Welcome · 2 Name · 3 Look · 4 Morning planning · 5 Evening review ·
// 6 Daily capacity · 7 First plan
const LAST_STEP = 7;

// The sky each screen is in: every answer brings the day on, and lifts the
// sun once more (--up in ui/daybreak.css).
const SKIES = [
  "dawn",
  "rose",
  "rose",
  "morning",
  "morning",
  "day",
  "day",
] as const;

const THEMES: { value: ColorMode; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

// The hours people usually choose; any other time goes in the field below.
const MORNINGS = ["07:00", "08:00", "09:00", "10:00"];
const EVENINGS = ["17:00", "18:00", "19:00", "21:00"];

const primary = buttonVariants({
  variant: "primary",
  size: null,
  className: "onb-cta gap-2 font-medium",
});
const ghost = buttonVariants({ variant: "ghost", size: "panel" });

/** Show a colour mode on the page now, and on the next load before hydration. */
function applyMode(mode: ColorMode) {
  const html = document.documentElement;
  applyDocumentTheme(
    "warm",
    mode,
    html.classList.contains("reduce-motion"),
    html.getAttribute("data-density"),
  );
  try {
    localStorage.setItem("presense_color_mode", mode);
  } catch {
    // Storage unavailable: the choice is still saved to the account.
  }
}

export function OnboardingWizard({ initial, children }: OnboardingWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState(initial.name);
  const [colorMode, setColorMode] = useState<ColorMode>(initial.colorMode);
  const [morning, setMorning] = useState(initial.morning);
  const [evening, setEvening] = useState(initial.evening);
  const [capacity, setCapacity] = useState(initial.capacityMinutes);

  const pageRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstName = name.trim().split(/\s+/)[0] ?? "";

  // Resume where a refresh left off.
  useEffect(() => {
    const saved = loadOnboardingStep(LAST_STEP);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved > 1) setStep(saved);
  }, []);

  // The look screen previews the selected mode on the page itself, so
  // what's ticked is what's shown. A layout effect, so it runs during the
  // commit: as a passive effect it could run after a tap on another mode
  // and overwrite it with the mode this render saw (flaky in CI).
  useLayoutEffect(() => {
    if (step === 3) applyMode(colorMode);
    // Step changes only; colorMode changes apply in onChange.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // The sun stops below the words, however long they run on this screen.
  useLayoutEffect(() => {
    const page = pageRef.current;
    const form = headingRef.current?.closest("form");
    if (!page || !form) return;
    const measure = () =>
      page.style.setProperty(
        "--words",
        `${Math.round(form.offsetTop + form.offsetHeight)}px`,
      );
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(form);
    return () => watch.disconnect();
  }, [step]);

  // Funnel: which screen each new account reaches (and so where people
  // stop). Best effort, after paint, never awaited.
  useEffect(() => {
    // A refresh renders step 1 before resuming: don't count that.
    if (step === 1 && loadOnboardingStep(LAST_STEP) > 1) return;
    void trackOnboardingEvent("onboarding_step", { step }).catch(
      () => undefined,
    );
  }, [step]);

  // Each screen is one question: move focus to it so keyboard and screen
  // reader users land on the new content, not the old button.
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    const root = headingRef.current?.closest("form");
    const field = root?.querySelector<HTMLElement>("[data-autofocus]");
    (field ?? headingRef.current)?.focus();
  }, [step]);

  const save = async (patch: OnboardingPatch) => {
    try {
      const result = await saveOnboardingSettings(patch);
      if (result.ok) return true;
      toast.error("Couldn't save that. Please try again.", {
        description: result.error,
      });
    } catch {
      toast.error("Couldn't save that. Please check your connection.");
    }
    return false;
  };

  const goTo = (next: number) => {
    setStep(next);
    saveOnboardingStep(next);
  };

  const patchForStep = (): OnboardingPatch | null => {
    switch (step) {
      case 2:
        return { display_name: name.trim() };
      case 3:
        return { color_mode: colorMode };
      case 4:
        return { nudge_time: toDbTime(morning) };
      case 5:
        return { shutdown_time: toDbTime(evening) };
      case 6:
        return { daily_capacity_minutes: capacity };
      default:
        return null;
    }
  };

  const handleNext = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (step === 2 && !name.trim()) return;
    const patch = patchForStep();
    if (patch) {
      setSaving(true);
      const ok = await save(patch);
      setSaving(false);
      if (!ok) return;
    }
    goTo(Math.min(step + 1, LAST_STEP));
  };

  const finish = async (planNow: boolean) => {
    if (saving) return;
    setSaving(true);
    const ok = await save({
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      onboarding_complete: true,
    });
    if (!ok) {
      setSaving(false);
      return;
    }
    saveOnboardingStep(null);
    void trackOnboardingEvent("onboarding_finished", {
      plan_now: planNow,
    }).catch(() => undefined);
    if (planNow) startFirstRun();
    else endFirstRun();
    router.replace("/");
  };

  const spinner = (
    <Loader2 aria-hidden="true" className="size-5 animate-spin" />
  );
  const continueLabel = (
    <>
      Continue <ArrowRight aria-hidden="true" className="size-4" />
    </>
  );

  const heading = (text: React.ReactNode, sub?: React.ReactNode) => (
    <>
      <h1
        ref={headingRef}
        id="onb-heading"
        tabIndex={-1}
        className="onb-title outline-none"
      >
        {text}
      </h1>
      {sub && <p className="onb-sub">{sub}</p>}
    </>
  );

  return (
    <div
      ref={pageRef}
      // Dawn is dark whatever the theme, so its words are the dark theme's.
      className={step === 1 ? "daybreak-page sunset" : "daybreak-page"}
      data-sky={SKIES[step - 1]}
      style={{ "--up": step - 1 } as React.CSSProperties}
    >
      {children}
      {step > 1 && (
        <button
          type="button"
          onClick={() => goTo(step - 1)}
          disabled={saving}
          className={`${ghost} onb-back`}
        >
          <ArrowLeft aria-hidden="true" className="size-4" /> Back
        </button>
      )}
      <main className="onb-main">
        <div
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={1}
          aria-valuemax={LAST_STEP}
          aria-valuenow={step}
          aria-valuetext={`Step ${step} of ${LAST_STEP}`}
          className="onb-dots"
        >
          {SKIES.map((_, i) => (
            <i key={i} data-on={i < step || undefined} />
          ))}
        </div>
        <form
          key={step}
          onSubmit={handleNext}
          aria-labelledby="onb-heading"
          className="onb-step"
          noValidate
        >
          {step === 1 && (
            <>
              {heading(
                "Clear your head.",
                "Get everything out of your head, pick what fits today, and actually start.",
              )}
              <div className="onb-actions">
                <button type="submit" className={primary}>
                  Get started
                  <ArrowRight aria-hidden="true" className="size-4" />
                </button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              {heading("What should we call you?")}
              <input
                data-autofocus
                aria-labelledby="onb-heading"
                autoComplete="given-name"
                autoCapitalize="words"
                enterKeyHint="next"
                maxLength={60}
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="onb-input onb-answer"
              />
              <div className="onb-actions">
                <button
                  type="submit"
                  disabled={saving || !name.trim()}
                  className={primary}
                >
                  {saving ? spinner : continueLabel}
                </button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              {heading(
                "How should Presense look?",
                "You can change this any time in Settings.",
              )}
              <div
                role="radiogroup"
                aria-labelledby="onb-heading"
                className="onb-answer onb-themes"
              >
                {THEMES.map((t) => (
                  <label key={t.value} className="onb-theme">
                    <input
                      type="radio"
                      name="color_mode"
                      value={t.value}
                      checked={colorMode === t.value}
                      data-autofocus={colorMode === t.value || undefined}
                      onChange={() => {
                        setColorMode(t.value);
                        applyMode(t.value);
                      }}
                      className="sr-only"
                    />
                    <span aria-hidden="true" className="onb-swatch">
                      {t.value !== "dark" && <i data-look="light" />}
                      {t.value !== "light" && <i data-look="dark" />}
                    </span>
                    {t.label}
                  </label>
                ))}
              </div>
              <div className="onb-actions">
                <button type="submit" disabled={saving} className={primary}>
                  {saving ? spinner : continueLabel}
                </button>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              {heading(
                `When do you like to plan your day${firstName ? `, ${firstName}` : ""}?`,
                "Morning planning opens then. Two minutes to decide what today holds.",
              )}
              <TimeChoice
                times={MORNINGS}
                value={morning}
                onChange={setMorning}
              />
              <div className="onb-actions">
                <button
                  type="submit"
                  disabled={saving || !morning}
                  className={primary}
                >
                  {saving ? spinner : continueLabel}
                </button>
              </div>
            </>
          )}

          {step === 5 && (
            <>
              {heading(
                "When do you usually call it a day?",
                "Your Evening review opens then, to close the day and rest.",
              )}
              <TimeChoice
                times={EVENINGS}
                value={evening}
                onChange={setEvening}
              />
              <div className="onb-actions">
                <button
                  type="submit"
                  disabled={saving || !evening}
                  className={primary}
                >
                  {saving ? spinner : continueLabel}
                </button>
              </div>
            </>
          )}

          {step === 6 && (
            <>
              {heading(
                "How much time do you usually have for your own things?",
                "Your daily capacity. Presense uses it to keep each day realistic.",
              )}
              <div
                role="radiogroup"
                aria-labelledby="onb-heading"
                className="onb-answer onb-pills"
              >
                {CAPACITY_CHOICES.map((minutes) => (
                  <Pill
                    key={minutes}
                    name="capacity"
                    checked={capacity === minutes}
                    onChoose={() => setCapacity(minutes)}
                  >
                    {minutes / 60}h
                  </Pill>
                ))}
              </div>
              <div className="onb-actions">
                <button type="submit" disabled={saving} className={primary}>
                  {saving ? spinner : continueLabel}
                </button>
              </div>
            </>
          )}

          {step === 7 && (
            <>
              {heading(
                `You're ready${firstName ? `, ${firstName}` : ""}. Let's plan your first day.`,
                "Empty your head, pick what fits today, and start on one thing. It takes about two minutes.",
              )}
              <dl className="onb-answer onb-summary">
                <div>
                  <dt>Plan at</dt>
                  <dd>{formatClock(morning)}</dd>
                </div>
                <div>
                  <dt>Review at</dt>
                  <dd>{formatClock(evening)}</dd>
                </div>
                <div>
                  <dt>Time a day</dt>
                  <dd>{capacity / 60}h</dd>
                </div>
              </dl>
              <div className="onb-actions">
                <button
                  type="button"
                  data-autofocus
                  disabled={saving}
                  onClick={() => void finish(true)}
                  className={primary}
                >
                  {saving ? spinner : "Plan my day"}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void finish(false)}
                  className={`${ghost} text-[var(--text-1)]`}
                >
                  Skip for now
                </button>
              </div>
            </>
          )}
        </form>
      </main>
    </div>
  );
}

function Pill({
  name,
  checked,
  onChoose,
  children,
}: {
  name: string;
  checked: boolean;
  onChoose: () => void;
  children: React.ReactNode;
}) {
  return (
    <label className="onb-pill">
      <input
        type="radio"
        name={name}
        checked={checked}
        data-autofocus={checked || undefined}
        onChange={onChoose}
        className="sr-only"
      />
      {children}
    </label>
  );
}

/** The usual hours to tap, and a field for any other time. */
function TimeChoice({
  times,
  value,
  onChange,
}: {
  times: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="onb-answer">
      <div
        role="radiogroup"
        aria-labelledby="onb-heading"
        className="onb-pills"
      >
        {times.map((time) => (
          <Pill
            key={time}
            name="time"
            checked={value === time}
            onChoose={() => onChange(time)}
          >
            {formatClock(time)}
          </Pill>
        ))}
      </div>
      <label className="onb-other">
        Or pick a time
        <input
          type="time"
          required
          data-autofocus={!times.includes(value) || undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}
