# AGENTS.md — Presense

The entry point for every coding agent and contributor. If another file disagrees with this one, **this file wins** — and the disagreeing file should be fixed or deleted in the same change.

## 0. How to work here

There is no ticket queue to obey. Read the code, form your own view, and make the smallest change that genuinely improves the product. Documentation, comments and old audit notes are **evidence, not proof** — verify a claim against the source before you rely on it. A comment saying something was fixed is not the same as it being fixed.

Before you finish, all of these must pass (CI runs each of them on every PR):

```bash
npm ci          # the lockfile must stay in sync with package.json
npm run lint    # zero errors
npx tsc --noEmit
npm test
npm run build
npx playwright test                                  # Axe + contrast; signed-in tests need the seed (CLAUDE.md)
npx -y deno check supabase/functions/*/index.ts      # Edge Functions, if you touched supabase/functions
```

`CLAUDE.md` has the other commands (bundle budgets, interaction smoothness, types) and the current measured state.

## 1. Architecture

**Next.js 16 App Router + React 19 + TypeScript strict.** Supabase for Postgres, Auth and Realtime. Zustand for client UI state, TanStack Query for server state, Tailwind CSS 4 for styling, Framer Motion for animation, Serwist for the PWA layer, Sentry for errors.

### Auth and identity

`src/proxy.ts` verifies the access token with `getClaims()` (locally, against the project's public key; no auth-server round trip) on every matched request and redirects unauthenticated page requests to `/login` (API routes get a JSON 401). The `(app)` layout then reads the session from cookies and publishes the user through `SessionProvider`.

**Client code must never call `supabase.auth.getUser()`.** It is a network round trip to the auth server on every call. Use `useUserId()` or `useSessionUser()` from `src/components/providers/SessionProvider.tsx`.

Authorization is enforced by **RLS**, never by the client. Every user-owned table has four per-operation policies (`users_own_<table>_{select,insert,update,delete}`) scoped `TO authenticated` with `(select auth.uid()) = user_id`. A `user_id` filter in a query is for index selection and clarity — it is not the security boundary.

### Data access

- Reads go through **TanStack Query**. Do not fetch in a `useEffect` and hold the result in `useState`; that pattern loses error state and re-fetches on every dependency change.
- **Never swallow a query error.** `data ?? []` on a failed query renders an empty state that tells the user their data is gone. Throw from the `queryFn` and render a real error state with a retry.
- Every mutation must check `error` before reporting success — use `safeMutate()` from `src/lib/supabase.ts`.
- Project the columns you need. `select("*")` is the exception, not the default.
- Every list query needs a bound (`.limit()` / `.range()`).
- User input in a PostgREST `or()` filter must go through `ilikeContains()` / `escapeFilterValue()` in `src/lib/utils.ts`. Raw interpolation lets input change the filter's structure.
- Optimistic task edits go through `src/lib/task-cache.ts`, which patches every task cache and returns a rollback. Do not hand-roll `getQueryData`/`setQueryData` pairs per call site.

### Types

The task row shape is `TaskRecord` in `src/lib/task-cache.ts`, derived from the generated `Database` types. Do not write a local `interface Task` — two divergent hand-written copies previously disagreed with the real column nullability and hid null-handling bugs behind `any`.

### Realtime

`RealtimeProvider` owns every channel and multiplexes all consumers of a table onto one subscription, with ref-counted teardown, echo suppression after local writes, and buffering while the tab is hidden. `useRealtime(table, onUpdate)` registers a listener and debounces invalidation — **it never opens a channel itself**. Opening a channel must never be able to crash the tree; failure degrades to "no live updates".

### Client boundaries

Much of the app is still client-rendered. That is a known weakness, not a target to imitate: prefer a Server Component, and keep interactivity in the smallest island that needs it. The Do list already renders on the server in the user's saved timezone (`do/page.tsx`); anything date-dependent there must go through `src/lib/zoned-date.ts` so server and client agree (see CLAUDE.md, *Timezone*).

Modals in `DynamicModals.tsx` are rendered **conditionally on their open state**. `ssr: false` alone does not defer a chunk — an unconditionally rendered `next/dynamic` component still downloads and mounts on every page load.

## 2. Invariants

1. `src/lib/env.ts` must never throw. Missing required vars log and return `""`; genuinely optional vars (Sentry DSN) stay silent.
2. There is one theme (light/dark only, per the 2026-09-13 design overhaul spec) — `normalizeThemeId()` always returns `"warm"` regardless of input. The `ThemeId` type still lists `"navy" | "forest"` for now because a handful of call sites key lookup tables by it; don't add new code that treats them as selectable themes.
3. `Dropdown.tsx` and `Popover.tsx` render through a portal. No z-index hacks.
4. `MotionProvider` uses `LazyMotion domMax strict`.
5. Never drop a DB column, and never edit or delete a migration once production has run it: a change is always a new migration. History starts at `supabase/migrations/20261009000000_baseline.sql`, a verified copy of production's schema; the migrations before it are kept, unrun, in `supabase/migrations_archive/`. Never squash again without proving the result rebuilds production (fresh `supabase db reset`, then diff `supabase db dump --schema public` against production's). (Deleting a genuinely unreferenced UI component *is* allowed — prove it is unreferenced first.)
6. Every Supabase mutation checks `error` before reporting success.
7. Every React error boundary reports to Sentry. Boundaries swallow the error, so the browser SDK never sees it otherwise. Client code uses `captureException` from `@/lib/sentry-client` (the lazy client); importing `@sentry/nextjs` statically in client code adds ~36 KiB gz to every page (PERF-09). Server code (route handlers, server pages) may import `@sentry/nextjs`.

## 3. Design system

Tokens live in `src/app/globals.css`. Use them; do not introduce one-off hex values or arbitrary spacing.

- **Row actions** (per-row edit/delete controls) use the `.row-actions` class, never `opacity-0 group-hover:opacity-100`. Hover-only controls are invisible and unusable on touch, and unreachable by keyboard.
- **View switches** use `SegmentedControl`. There is one such control, not two.
- Touch targets are 44px on touch screens: small visual controls get the hit area from `.tap-target` / `.chip` (`@media (pointer: coarse)`), not by growing visually.
- Prefer calm and legible over decorated. No gratuitous glass, gradients, or motion.
- **Sunrise / sunset, and the landscape.** Light mode is "sunrise" (warm cream); dark mode is "sunset" (plum dusk). The page behind everything is one flat colour, `--bg-base`: no gradient, wash or glow, on pages or panels. Home and the focus timer stand in one landscape: `Landscape` (`components/ui/Landscape.tsx`, `.land` in globals.css): a sky gradient, the sun, three ink ridges. Its sky follows the hour (`skyFor` in `src/lib/sky.ts`, same breaks as `greetingFor`) with the page's clock, so server and browser agree. Colours are the `--land-*` tokens, four skies for each mode. Text on it uses `--text-1` or `--text-2` only: Axe can't measure contrast over a gradient, and accent, status and `--text-3` colours fall under 4.5:1 on the hills. The ridges come from `scripts/generate-landscape.mjs`; rerun it rather than editing `landscape-ridges.ts`. The only other sanctioned gradient is the short fade that hides content scrolling under a fixed bar. Don't add others.
- **Type.** Page titles (`.text-page-title`, `.text-page-greeting`, `PageHeader`) are Newsreader; everything else is Inter. Nothing a user must read is below `--text-caption` (11px). Size text with the `--text-*` tokens (the `length:` arbitrary-value form), never raw pixel sizes.
- **Colour.** Tailwind's palette is switched off (`--color-*: initial`), so `text-white`, `bg-red-500`, `bg-black/50` compile to *nothing*. Use tokens, or the semantic utilities `text-danger` / `text-success` / `text-warning` / `text-info` / `text-on-accent` / `bg-overlay`. Never `rgba(255,255,255,…)`: it disappears in light mode.
- **Motion.** House curve is `--ease-out`; exits run faster than entrances; framer springs are critically damped (`damping ≥ 2·√stiffness`) so nothing overshoots. `MotionProvider` honours both the OS setting and the in-app Reduce motion toggle. Use `transition` / `transition-[…]`, never `transition-all`.
- **Ensō, the motion signature.** The hand-painted ensō (`Enso` in `components/ui/Enso.tsx`) is Presense's one piece of character motion: ink drawn in a single brush stroke, then the dot (the present moment) lands, then it rests. It appears where a moment earns it: signing in, finishing a task (the checkbox closes into the ensō and the title is crossed out with a brush line), an empty day on Do, the end of a focus session, and as the spinner while something loads. It also measures: the focus timer paints it over the session, and Home's week shows each day as one circle, painted by how much the day held. It draws once and never loops (except as a spinner), uses only CSS (`.enso-draw`, a conic mask on `--enso-p`), and shows finished under Reduce motion. The other decorative motion is the landscape's: hills, sun and birds arrive once (not on phones on Home and Do: movement during a page load cost ~150 ms of blocking there), the hills drift with the scroll (a CSS scroll timeline, no listener), Do's flag waves three times (on phones only once the day is done), and the session's ring takes three slow breaths. Don't add more; when a moment deserves one, reach for the ensō. Never put a transition on `--enso-p` in the timer: it would repaint the masked ring every frame for the whole session. The logo (`BrandMark`, the favicons and the app icons) is the same brush, still: ink in the text colour with an `--accent` sun. Small sizes use the one-stroke brush; the home screen icons in `public/` use the bristled one. Every icon file in `public/` (favicons, Apple touch icon, manifest PNGs) is rendered by `scripts/generate-icons.mjs`; rerun it rather than editing them. The brush shapes are generated by `scripts/generate-enso.mjs`; regenerate rather than hand-edit `enso-brush-ink.ts` / `enso-brush-small.ts` (two files so the logo never pulls in the bristled one), and remeasure the dot position in `Enso.tsx` if the shape changes.
- **Controls.** One page header (`PageHeader`), one view switch (`SegmentedControl`; `look="tabs"` for a page's own views, as on Do), one filter/toggle chip (`.chip` + `aria-pressed`; `.chip-k` with `--k` when the choice has a colour), one switch (`.toggle-track` button with `role="switch"` + `aria-checked`).
- **Do's mountain.** `DoLand` (rendered by `do/layout.tsx`) is the landscape with a path up its tallest hill to a flag. The path is part of the hills: each leg is drawn inside its own ridge's `<svg>`, so a nearer hill covers it, and the walked part is today's finished share (`dayProgress`, set as `--walk` by `DoTrail`). The drawings come from `scripts/generate-do-trail.mjs`; rerun it rather than editing `do-drawings.ts`. Animate a small wrapper element, never an `<svg>` or something inside one: that repaints on the main thread every frame.
- **The week's range.** The calendar and the week in review stand under one range (`WeekSky` + `WeekRange` in `components/ui/WeekScene.tsx`) with a peak over each day's column, higher for a fuller day, and the sun behind today. `weekRange` in `src/lib/calendar-week.ts` draws it from the counts (due tasks in the calendar, finished ones in the review; a month adds its weekdays together). One range only, the full width of the screen, no second one behind it. The peaks have to stay over their columns, so the day names, the hours and the range share the same width: the hours' scrollbar sits outside it. The scene is drawn inside the page, and `.do-page:has(> .do-body > .week-scene)` hides Do's own mountain and title. The words never call a quiet week worse (`src/lib/week-words.ts`).
- **Inbox's wire.** `InboxLand` (rendered by `inbox/layout.tsx`) is the landscape with a wire across it, running past both edges of the screen, and `InboxBirds` puts one bird on it for each unsorted thought: sorting one sends its bird off, an undo brings it back. Drawing and birds share one starting point in globals.css (`.inbox-wire`, `.inbox-birds-wire`), so change both together. The hills, pole and wire come from `scripts/generate-inbox-wire.mjs`; rerun it rather than editing `inbox-drawings.ts` or `inbox-wire-curve.ts`. The scene itself never moves; on desktops every other bird looks around three times. Each thought has its three places as buttons, no menu. On phones every page's hills are drawn without edge smoothing (`crispEdges`): it delayed the first paint.
- **Think's lake.** `ThinkLand` (rendered with the page's header; `thread` for the lower one over a thread) is the landscape with still water: each hill is drawn again upside down below the shoreline, and the only things that move are two sets of sun glints and the boat, each a small box moved by `transform` (on phones they start after the first paint). The hills come from `scripts/generate-think-lake.mjs`; rerun it rather than editing `think-drawings.ts`. The page is a desk: one large card (`worthAnotherLook` in `src/lib/think-desk.ts`: the thread left alone longest, three weeks or more, else the latest), Today's note beside it, then the rest as equal cards. A thread is one timeline that ends in the box where you continue it, with what grew from it and what's close to it at the side. Its own colour (`thread-colors.ts`) marks the dot, line and rings.
- **Task cards** show one state at a time through `data-state` on `.task-card` (`plain`, `late`, `moved`, `rest`, `run`, `done`), each with its own border, surface and, where there's something to do about it, one line at the bottom. An earlier date reads "From 25 Sep", never "Overdue".
- **Category and priority colours** are the `--cat-*` and `--priority-*` tokens. Get a category's colour from `categoryInk()` in `src/lib/constants.ts` (it keeps the hue a user picked, at a lightness that reads in both modes) and pass it as `--k`; priorities come from `PRIORITIES`. The colour never stands alone: the name is always there.
- **Navigation.** The desktop rail opens over the page and never pushes it (the landscape's width counts on that). Rows and the capture button are pills, the name beside the logo is `.wordmark` (Newsreader). Shortcut hints are drawn from `data-key`, so they stay out of the row's accessible name.
- **Panels & menus.** Edit/add surfaces use `Sheet` (portalled to `document.body`; actions go in its `footer` prop, tied to the form with `form="…"`). Every panel has the same frame, the `.panel-*` classes: a serif title and round close button (`subtitle` for one quiet line, `side` for a tall panel on the right of a desktop), a body of evenly spaced `.panel-groups`, and a footer with the quiet action on the left and one primary on the right (`Button size="panel"`). Inside: `.panel-field` for a field with an icon, `.panel-box` + `.panel-row` for rows that belong together, `.panel-choice` for one answer out of several. No illustration or dial in a panel. Selects use `Dropdown`, popovers `Popover`: both position with `transform: false` because framer-motion owns the panel's transform. Floating UI that handles Escape calls `preventDefault()` so the enclosing sheet or dialog stays open. Field labels use `.field-label` (sentence case); `.text-label` is for section eyebrows only.
- **Remember's house and Settings' windmill.** `RememberLand` and `SettingsLand` (`components/ui/PlaceLand.tsx`, rendered by each page's layout) are the landscape with one building standing on a hill. Drawings come from `scripts/generate-places.mjs`; rerun it rather than editing `place-drawings.ts`. The only things that move are the smoke and the sails, each a small box moved by `transform`. In Remember the thing's name is the boldest text in its row, with its place under it; "Still there?" appears once it hasn't been seen for 30 days (`src/lib/seen-words.ts`).
- **Trash's branch.** `TrashLand` (rendered by `trash/layout.tsx`) is the landscape under a bare branch that hangs from the right edge of the screen at any width. Four leaves let go in turn, swing down and grow back, each a small box moved by `transform` and `opacity`; the rest are part of the drawing. The branch comes from `scripts/generate-trash-branch.mjs` and the hills from `scripts/generate-places.mjs`; rerun them rather than editing `trash-drawings.ts` or `place-drawings.ts`. Keep the sun clear of the branch. Styles are in `trash/trash.css`. A row leaves the list at once on "Bring back" and returns if the save fails; a narrowed list (`?filter=`) always says so and links to everything.
- **The daily rituals fill the screen** (`RitualOverlay`, pieces in `components/features/ritual/`). A sky, a sun and three hills behind one sheet that holds the work. The sun is the progress: half up over the hills, higher at each morning step, clear of the sheet at the last; closing the evening sets it, and night (`RitualScene sky="night"`) fades in over it with the ensō. It moves by one transform driven by `--sun` (0 to 1). The morning follows light and dark mode; the evening is always dark, through the `.sunset` class, which re-declares the dark tokens on one part of a page. The far hills dip in the middle so no peak cuts the sun: drawings come from `scripts/generate-ritual-hills.mjs`, never edited by hand. Styles are in `ritual/ritual.css`, loaded with the ritual, not in `globals.css`. A ritual stays mounted 260 ms after closing to fade out (`RitualOverlayDynamic`).
- **Sign-in and Welcome are one morning** (`Daybreak`, `components/ui/Daybreak.tsx`, drawn on the server so neither page ships script for it). Sign-in is hills under the ensō, whose dot is the sun. Welcome starts before dawn; each of its seven screens lifts the sun straight up from a level horizon (`--up`) and brings on the next sky (`data-sky`: dawn, rose, morning, day). The first lift clears the horizon in one go so the sun is never cut oddly, and `--words` (measured by the wizard) keeps it below the text. Skies are finished pictures laid over each other and faded in, so nothing repaints. Dawn is dark in both modes (`.sunset`); the rest follow the mode, which previews the choice on the "look" screen. With no saved mode both pages follow the device. Hills come from `scripts/generate-daybreak.mjs`, never edited by hand; styles load with these two pages, not in `globals.css`.
- **The offline screen** (`app/~offline/`) is Sign-in's scene with fog over it: a veil, and two banks that drift by `transform`. The service worker stores its HTML, all stylesheets and the icons, but no script files, so it has to work without any: "Try again" is a plain link to the same address, and one inline line reloads it when the connection returns. It promises only what the capture outbox does (captures and new tasks wait on the device); edits aren't kept.
- **The 404 screen** (`app/global-not-found.tsx`, behind `experimental.globalNotFound`) is Sign-in's hills with a signpost against the sun. Don't move it to `app/not-found.tsx`: Next.js sends that file along with every page of the app. Don't use a catch-all route that calls `notFound()` either: its HTML arrives empty and ignores light mode until script runs. It brings its own `RootLayout`, imported first so `globals.css` loads before the scene's styles.
- **Settings** is a page, not a panel: `/settings?section=…` (`app/(app)/settings/`, sections in `sections.ts`). On a computer the list sits beside the open section; on a phone the list is its own screen and Back returns to it. Switching sections changes the address with `history.pushState`/`replaceState`, never a server trip. Sections are built from `Group`, `Row`, `SwitchRow` (the whole row is the switch) and `Stepper` in `parts.tsx`. Everything saves by itself through `useSavedSettings`: the store changes at once, only the changed fields are sent, and a failed save keeps the change and offers "Try again". Links to it use `prefetch={false}`. Its styles are in `settings/settings.css`, not globals.css, which every page waits for before painting.
- **Haptics** go through `useHaptics()`: short single pulses; only `error` repeats.
- **Feedback.** `sonner` toasts are the only in-app feedback. A reversible write (trash, complete, route, snooze) shows a past-tense success toast with Undo ("Task moved to trash"). A failure shows `friendlyError(err)` from `src/lib/friendly-error.ts`, never raw database wording or a silent no-op.
- **Deleting.** Deleting something the user made is a soft delete through `src/lib/item-lifecycle.ts` (the only code that writes `status`), recoverable from `/trash` for 30 days. Anything permanent (Trash's "Delete forever", "Clear stale places", deleting the account) asks first through `ConfirmModal` and says it can't be undone. Status meanings: `docs/architecture/status-lifecycle-vocabulary.md`.
- **Keyboard.** App-wide shortcuts live only in `AppContentWrapper`'s handler, and are inert while the user is typing. A component listens for keys only while it's open (Escape, its own lists). Dialogs and sheets trap and restore focus through `useDialogFocus`.
- **Mobile shell.** Bottom navigation is a floating dock (`.dock`, tabs flagged `bottom` in `nav-config.ts`, split evenly around a centred Capture). The top bar follows the large-title pattern: its title only fades in once the page's own title has scrolled away.

## 4. Line endings

The working tree is CRLF. Tools that rewrite files in LF produce whole-file diffs — normalise before committing.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
