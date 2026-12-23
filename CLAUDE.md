# CLAUDE.md — Presense

**Read [`AGENTS.md`](AGENTS.md) first.** It holds the architecture, the invariants and the quality bar. This file only adds the commands and the current measured state, so the two cannot drift apart.

## Commands

| Task | Command |
|---|---|
| Dev server | `npm run dev` |
| Lint | `npm run lint` (must be 0 errors) |
| Typecheck | `npx tsc --noEmit` |
| Unit tests | `npm test` |
| Build | `npm run build` |
| E2E / a11y | `npx playwright test` (seeds the test account once in `tests/global-setup.ts` when `SUPABASE_SERVICE_ROLE_KEY` is available; without it, as in CI, the signed-in tests skip) |
| Bundle budgets | `npm run check:budgets` (needs a prod server on :3000) |
| Interaction smoothness | `node scripts/interaction-perf.mjs --cpu 4` (needs a prod server on :3000 and the seeded account; run before and after any perf change, since load-time numbers don't cover hovers, opens and closes) |
| Regenerate DB types | `npm run types:generate` |
| Check DB type drift | `npm run types:check` (needs Supabase CLI auth + network) |

## Production domain

| | |
|---|---|
| Live URL | **https://getpresense.vercel.app** (Vercel project `presense`, team `zamans-projects-4a7dbf2d`) |
| Old URL | `https://presense-kohl.vercel.app`: 308-redirects to the live URL (path and query kept), set in Vercel → Settings → Domains. **Never delete it:** the redirect needs it attached, and a released name can be claimed by anyone, who would then receive every old link and installed PWA. Don't link to it. |
| Not ours | `presense.vercel.app` is an unrelated app by someone else. Never link to it. |

- The code never hardcodes its own domain. Auth redirects come from the browser/request origin (`src/lib/auth-redirect.ts`, `src/app/auth/callback/route.ts`), which is why a domain change needs no code change. Keep it that way: derive absolute URLs from the request, don't add a domain constant.
- Changing the domain again means updating, outside the repo: Supabase → Authentication → URL Configuration (Site URL, plus `https://<domain>/auth/callback` in Redirect URLs, otherwise sign-in fails), the README demo link, and the Google OAuth consent screen's home page / privacy links. Google's redirect URI is Supabase's own callback, so it doesn't change.
- **Supabase redirect rules (checked 2026-10-02).** The Site URL is the live public address. It's where Supabase sends any return address that isn't allowed, so if it points at a protected `*-zamans-projects-*.vercel.app` URL, users land on Vercel's "You Need Access" page. Redirect URLs are exact addresses: never put `*` in the host. `*` matches any text up to a `.`, so `https://presense-*-zamans-projects-4a7dbf2d.vercel.app` also matched a free `presense-x-zamans-projects-4a7dbf2d.vercel.app` that anyone could register, letting them receive other people's sign-ins. Production uses the exact callback path; `**` is only for `localhost` ([Supabase docs](https://supabase.com/docs/guides/auth/redirect-urls)). To check without signing in: `GET <supabase-url>/auth/v1/verify?type=magiclink&token=x&redirect_to=<url>` redirects to `<url>` only if it's allowed, and to the Site URL otherwise. Supabase also always allows any path on the Site URL's own host (built in, can't be switched off), so `https://getpresense.vercel.app/anything` passing is expected, not a leftover `**` entry.

## Sign-in

Google is the only sign-in method (`src/app/(auth)/login`). Email links were removed on 2026-10-02 because Supabase's built-in mailer only delivers to the project's own team members, so they never reached real users. Don't bring email sign-in back without first setting up custom SMTP (Supabase → Authentication → Emails → SMTP Settings); the closed PR #54 has a link-plus-code version ready for that day.

**Test account (`perf-test@presense.app`).** `scripts/seed-test-user.mjs` upserts it and prints a session cookie for `tests/authed-do.spec.ts`, `scripts/lighthouse-authed.mjs` and manual signed-in checks (needs `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`; a worktree needs its own copy and its own `npm ci`, since Turbopack won't compile from the main checkout's `node_modules`). The session is minted with the service role: `auth.admin.generateLink({ type: "magiclink" })` and then `verifyOtp({ token_hash })`. Nothing is emailed, and it works with the Email provider off (checked 2026-10-04: password and self-service OTP sign-in both still answer "Email logins are disabled"). The account has no known password: each run sets a random one. Don't switch the Email provider back on for testing.

**Playwright runs full Chromium (`channel: 'chromium'`), not the default headless shell.** The shell kills the renderer on `/` and `/do` ("bad Mojo message … OnDeviceSpeechRecognition") as soon as `useSpeechCapture` calls `SpeechRecognition.available()`. Real Chrome is fine. Run `npx playwright install chromium` once if the full build is missing.

`types:check` is **not** wired into `build`. It used to run as a `prebuild` hook, which meant any build without Supabase CLI access — CI included — failed before it started. Run it deliberately after a migration.

## Usage funnel

`public.product_events` (migration `20261124120000_product_events.sql`) is first-party usage logging, so drop-off can be read straight from Supabase. Nothing goes to a third party and no content is stored: names are a closed list (a `CHECK`), props are a step number or a source, ≤512 bytes. Client code calls `track()` / `trackAppOpen()` from `src/lib/track.ts` (fire and forget, production builds only); onboarding uses the `trackOnboardingEvent` server action so supabase-js stays out of its bundle. The privacy policy says this; update it if you add an event that records something new.

| Event | Where | Props |
|---|---|---|
| `onboarding_step` | each screen of `/onboarding` reached | `step` (1–7) |
| `onboarding_finished` | Plan my day / Skip for now | `plan_now` |
| `first_plan_finished` | the first morning plan after onboarding is done | |
| `app_open` | once per device per local day, 4 s after the app shell loads | |
| `focus_started` | Start in the focus view | `minutes` |
| `reminders_offered` / `reminders_turned_on` | the post-plan offer, or "Turn them on" under Remind me | `source` |

The rest of the funnel is already in `items`, `session_logs` and `ritual_logs`. Exclude the seeded test account (`email like '%@presense.app'`). Example, per real account:

```sql
select u.created_at::date as joined,
  max((e.props->>'step')::int) filter (where e.name = 'onboarding_step') as furthest_step,
  bool_or(e.name = 'onboarding_finished') as onboarded,
  bool_or(e.name = 'first_plan_finished') as first_plan,
  count(distinct e.created_at::date) filter (where e.name = 'app_open') as days_opened,
  count(*) filter (where e.name = 'focus_started') as starts,
  bool_or(e.name = 'reminders_turned_on') as reminders
from auth.users u left join public.product_events e on e.user_id = u.id
where u.email not like '%@presense.app'
group by u.id order by joined desc;
```

## Router cache

- `experimental.staleTimes.dynamic: 60` (`next.config.ts`) keeps a visited page's server payload for a minute, so returning to a tab doesn't wait on the server. On a 4x-throttled phone: Do 650-730 ms -> ~155 ms, Home ~530 -> ~90 (2026-12-22). It's safe because every view reads its rows from the TanStack Query cache before the server's payload. A new page that renders rows straight from the server would show them up to a minute old: read through the query cache, or call `router.refresh()` after the edit.
- **Sign-out and account deletion must be full page loads** (`window.location.replace`, `settings/AccountSection.tsx`), never `router.push("/login")`: a client navigation would keep the previous account's cached pages in memory.

## Service worker and reminders

- The worker is `src/app/sw.ts`, bundled and served at `/serwist/sw.js` by the route `src/app/serwist/[path]/route.ts` (`@serwist/turbopack`). Until 2026-10-03 production had **no** worker: `@serwist/next` only hooks webpack, and `next build` uses Turbopack. Don't bring `@serwist/next` back. `public/sw.js` is a stale local leftover if you see one.
- It caches static assets only. Pages, RSC, `/api` and Supabase are network-only so no one's tasks stay in Cache Storage after sign-out; don't switch to Serwist's `defaultCache`. It's registered by a plain `register()` in `ServiceWorkerRegistrar`, not Serwist's provider: the provider ships `@serwist/window` (and would cache pages on navigation), and it pushed `/login` over its JS budget. `/serwist/` is outside the proxy matcher (a worker script can't redirect), `/~offline` is a public route (it's precached), and the CSP has `worker-src 'self'` (with `'strict-dynamic'`, `'self'` in script-src doesn't count).
- **Reminders are Web Push from the server** (Phase 1, 2026-10-04). Two kinds, both opt-in at a time the user chose: a task's "Remind me" (`items.remind_at`, never derived from `deadline`) and the morning/evening ritual at `nudge_time`/`shutdown_time` in `user_settings.timezone`, skipped if that ritual is already done today. `notifications_enabled = false` silences both. The app never shows a notification itself any more.
- Flow: `push_reminders` cron (every minute) → Edge Function `push_reminders` → `claim_push_reminders()` (marks rows sent as it returns them, `SKIP LOCKED`, drops anything >15 min late) → sends to every row in `push_subscriptions` for the user, deleting 404/410s. Devices register through `register_push_subscription()` (`src/lib/push.ts`) when the Settings switch is turned on, and again on every app open (`AppInitializer`), because browsers drop subscriptions silently. Sign-out unsubscribes.
- Reminders are offered where they matter, not only in Settings (`src/lib/reminder-optin.ts`): "Turn them on" under a task's Remind me asks for permission in the same tap, and once per device, after the morning plan, a toast offers a nudge at the planning time. Neither asks again after the browser has blocked notifications, or if Reminders were switched off in Settings.
- Payload is Safari's declarative format (`{ web_push: 8030, notification }`, built in `supabase/functions/_shared/push-payload.ts`); the worker's `push` handler shows it elsewhere. A task reminder opens `/do?remind=<id>` (`ReminderSheet`: Start, or Later at routine times). Later sets `snoozed_until` too, so repeated snoozes feed the stuck-task help; nothing ever pushes about a stuck or overdue task.
- Secrets: `VAPID_KEYS` (private JWK pair) and `VAPID_SUBJECT` are Edge Function secrets; the public key is `VAPID_PUBLIC_KEY` in `src/lib/push.ts`. Rotating means changing both; devices re-subscribe on next open. Lockfile changes: see the legacy-peer-deps note in the PR #64 history (`npx -y npm@10 install --legacy-peer-deps=false`, the npm 10 that CI's Node 22 ships).

## Timezone

- `user_settings.timezone` is the zone the server uses: ritual reminders (`push_reminders`) and the server-rendered Do list. **Settings → "Set timezone automatically"** (`timezone_auto`, default `true`, migration `20261005140203`) keeps it equal to the device's: `TimezoneSync` (in the `(app)` layout) saves the device zone when they differ, silently, on an idle callback (reading the zone during hydration cost Home ~25 ms of blocking). Off: the picker shows and the chosen zone stays. Like a phone's "Set automatically"; Sunsama and Todoist keep an account timezone the same way.
- **The Do list and Home render on the server** in the saved zone at request time (`do/page.tsx` → `DoView`'s `clock`; `page.tsx` → `HomeView`'s `clock`, which also produces the server greeting so they never disagree). Home's summary (`summarizeDashboard`) takes the same clock: days and weeks are calendar-date keys in that zone. Its date logic goes through `src/lib/zoned-date.ts`, `src/lib/do-buckets.ts` and `DisplayClock` (`useLiveClock`: the hydrating render reuses the server's clock, then it moves to the device zone and a minute tick), with a fixed `en-US` locale. Don't reintroduce `toDateString()`/`toLocale*(undefined)` in `TaskCard` or the bucketing: the browser's zone or locale differing from the server's breaks hydration.
- **Known limitation:** with the switch *off* and the device elsewhere, the Do list and reminders follow the chosen zone but other screens (Home, calendar, rituals, capture's "tomorrow 9am") still use the device clock. With it on (the default) they agree. Chromium reports some zones by old ids (India is `Asia/Calcutta`); Settings shows `Intl`'s readable name, not the id.

## Scheduled jobs

`pg_cron` calls three Edge Functions: `push_reminders` (every minute, sends due reminders), `cron_recurrence` (hourly at :05, re-creates completed recurring tasks; nothing in the app does this) and `cron_cleanup` (01:00 UTC, hard-deletes rows soft-deleted 30+ days ago). Defined at the end of `supabase/migrations/20261009000000_baseline.sql` (history in `supabase/migrations_archive/20261002094935_cron_jobs_read_vault.sql` and `…_push_reminders.sql`); the URL, the public anon key and `cron_secret` come from Vault, never inline. `cron_secret` must equal the `CRON_SECRET` Edge Function secret.

- **`cron.job_run_details` saying "succeeded" proves nothing**: pg_net only queues the request. Check the answer in `net._http_response` (kept ~6 h). Until 2026-10-02 the hourly job sent a placeholder key and got 401 on every run.
- **A fourth job, `prune_cron_history` (01:30 UTC), is plain SQL**: it deletes `cron.job_run_details` rows older than 7 days (migration `20261222120000_prune_cron_history.sql`). pg_cron never prunes that table itself; with a job every minute it had reached 98 MB of a 113 MB database by 2026-12-22. A migration file in the repo doesn't prove a job is running: confirm with `select jobname from cron.job`. The delete frees space for reuse; it doesn't shrink the table on disk.
- **Edge Functions don't deploy on merge.** After changing `supabase/functions/*`, deploy (`supabase functions deploy <name>` or the Supabase MCP) and confirm a 200. Type-check first: `npx -y deno check supabase/functions/<name>/index.ts`.

## Verified state (2026-11-26)

Re-run on `main` after #144, #143 and #133 (2026-11-26). Toolchain: Next.js 16.4.6, React 19.3.1, TypeScript 5.9, ESLint 10.15, Vitest 5.1, Sentry 11.12, supabase-js 2.119, lucide-react 1.73. Rows that carry their own date (bundle budgets, Playwright with the seed, Lighthouse, code scanning, push) weren't re-measured then; CI re-checks the budgets and the public Playwright tests on every PR.

| Gate | Result |
|---|---|
| `npm ci` | ✅ clean with npm 10 and `--legacy-peer-deps=false` (as CI, Node 22, matching Vercel and `engines`) |
| `npm run lint` | ✅ 0 errors, 7 warnings (4 `exhaustive-deps`, 3 React Compiler skips; ESLint 10; Next's config goes through `@eslint/compat`'s `fixupConfigRules` for eslint-plugin-react, see `eslint.config.mjs`) |
| `npx tsc --noEmit` | ✅ clean, `tests/` included |
| `npx -y deno check supabase/functions/*/index.ts` | ✅ clean, all four (`cron_cleanup`, `cron_recurrence`, `push_reminders`, `push_test`); CI's `edge-functions` job runs it with `--node-modules-dir=none` |
| `npm test` | ✅ 976 passed / 107 files; `npm run test:coverage` 73.9% statements, thresholds met |
| `npm run build` | ✅ |
| Bundle budget gate (`check-budgets.mjs`, in CI) | ✅ `/login` 166.0 KiB gz vs 166.7 budget, after Next 16.4.5 (pino no longer ships to the browser, see *Known weak points*). CI measures a `--webpack` ANALYZE build, which counts lucide's core twice (page chunk and the layout's shared chunk); the Turbopack build production ships reads 201.6 KiB, so compare like with like. History of every budget change is in `perf-budgets.json` |
| `npx playwright test` | ✅ 8 passed against `next start` with the seed (2026-10-10); CI's `e2e` job runs the 3 public ones (login Axe + contrast, sanity) |
| Lighthouse, signed in (`lighthouse-authed.mjs --runs 5`, mobile, 4x CPU) | ✅ 2026-10-13 (`5c0115f`, two rounds): `/do` TBT 180 / 165 ms, LCP 2.1–2.2 s, Speed Index 2.4–2.5 s. Home TBT 166 / 168 ms, Speed Index 2.8–3.0 s, LCP 3.6–3.9 s (local only: see *Known weak points*). Medians; `next start` on :3111, `benchmarkIndex` 2372 |
| Database migrations | ✅ local and production both list `20261009000000_baseline`, `20261010120000_search_threads` and `20261124120000_product_events` (production's `supabase_migrations.schema_migrations`, 2026-11-26). The baseline is a verified copy of production; older history is in `supabase/migrations_archive/` |
| `npm audit --omit=dev` | ✅ 0 vulnerabilities (5 moderate in Sentry's `glob`/`minimatch` chain appeared with Sentry ≤ 11.10; fixed by 11.12 in #143). Re-run 2026-12-22 after lockfile-only bumps: `vite` 8.3.7 (critical, dev-server RCE), `semver` 7.8.6 under `sharp` (moderate), `minimatch` 11.0.10 (low). Plain `npm audit` is 0 too since the dev-only bumps the same day (`cross-spawn` 7.1.1, `parse5` 8.1.1, `ws` 7.5.14, `semver` 6.3.2 / 7.8.6). `@serwist/turbopack` 9.6.0 pins `semver` 7.8.5 exactly, so `package.json` overrides it to 7.8.6 for that package only; drop the override once Serwist moves its pin |
| GitHub code scanning / Dependabot (2026-10-10; a Claude Code session can't read these alerts, so check them on GitHub) | ⚠️ 1 open / ✅ 0 open. The one is osv-scanner #82, `braces@3.0.3` (high), reached only through the ESLint chain (`@next/eslint-plugin-next` → `fast-glob` → `micromatch`); dev-only, nothing ships it, waits for upstream (2026-12-22: the OSV database no longer lists anything for `braces@3.0.3`, nor for any other package in the lockfile; the alert itself not re-checked). Semgrep's `detect-non-literal-regexp` hits on `capture-router.ts`'s keyword patterns are dismissed as false positives (constant lists, escaped) |
| Push reminders, end to end | ✅ real Microsoft Edge subscribed on the live site got a reminder from the deployed `push_reminders` within seconds (twice); Android (Brave) registered, got a test push and a task reminder. Not yet seen: iPhone, a ritual push at a real nudge/shutdown time (checked 2026-10-04) |

The seeded test account signs in again since #69 (session minted with the service role, see *Sign-in* above), so `tests/authed-do.spec.ts` and `scripts/lighthouse-authed.mjs` reach signed-in pages. Pasting that session into a browser by hand is blocked by Claude Code's auto-mode credential check; go through Playwright, which injects the cookie itself.

`ci` is a required status check on `main` (ruleset "main: require ci", admin bypass), so PRs can't merge until it passes and GitHub auto-merge works.

`/onboarding` initial JS: 200.1 KiB gz, 13 scripts (`next build` + `next start`, measured like check-budgets but with the seeded session; 2026-09-25). `/login` was 202.9 KiB measured the same way, before it became Google-only on 2026-10-02 (email form and Turnstile removed). On 2026-10-02 every script `/login` fetches until network idle, each gzipped, came to 235.7 KiB / 14 scripts before the brush ensō and 237.6 KiB after (+1.9 KiB; LCP unchanged). That method counts lazy chunks too, so it isn't directly comparable with the 202.9 figure. check-budgets can't cover it: the route needs a signed-in account that hasn't finished onboarding.

The bundle and Web Vitals figures below predate the 2026-09 design pass; re-measure before relying on them.

Measured on the authenticated app shell (`next start`, uncompressed, headless Chromium):

| Metric | Before | After |
|---|---|---|
| JS transferred | 2,369 KB | 2,179 KB (−8.0%) |
| JS requests | 52 | 45 |
| Total transferred | 2,567 KB | 2,361 KB |

The bundle is still large. See "Known weak points" for the current Lighthouse figures.

## Known weak points

- **Landscape on Home and Do, measured 2026-12-22** (this build against the one before it, back to back, `--runs 3` each, Playwright's Chromium, `benchmarkIndex` ~2100, so only the differences mean anything): `/do` TBT 418 vs 406 ms, LCP 2.9 vs 2.7 s; Home 436 vs 377 ms, LCP 2.9 vs 2.6 s. With the hills rising and the flag waving during a phone's load it was 547–663 ms on `/do` and ~576 ms on Home: Lighthouse showed it as Rendering (56 → 431 ms) and Style & Layout, not script. Keep looping or entrance motion out of a phone's page load.
- **Keep scratch files out of the repo root when measuring CSS.** Tailwind scans every file git doesn't ignore, so stray scripts or a copied build folder add utilities nobody uses (it read as +15 KB of CSS here).

- **Total Blocking Time is within budget (200 ms) as of 2026-10-13** (`main` at `5c0115f`, two rounds of `--runs 5` on :3111, mains power, Lighthouse `benchmarkIndex` 2372): `/do` 180 / 165 ms, Home 166 / 168 ms. Record `benchmarkIndex` (in `lh-authed-report.json` → `environment`) with every figure: the 4x slowdown is relative to the host, so a busier or slower machine moves every number. The history below is how it got here.
  - **Home paints its header without waiting for the dashboard** (2026-10-13). `HomeView` draws the greeting and the tip (Home's largest paint) at once; the dashboard body and the ritual badge each have their own `Suspense` and read the streamed rows there. Before, the whole view waited for `fetchDashboardRows` (eight parallel Supabase queries; from a local `next start` they cross India → Sydney, 1.9–3.7 s), so local Home LCP read 3.6–9.5 s; now 2.3–3.5 s. Cost: the header and the dashboard hydrate in two tasks instead of one, ~20–35 ms more TBT (six runs per build; that afternoon's runs were noisy, 281–465 ms for the same build). Don't wrap the header back into the dashboard's boundary. Production runs next to the database (`syd1`), so local Home LCP still overstates what users see.
- **How blocking time came down.** `node scripts/lighthouse-authed.mjs <url> --runs 5` (mobile preset, real 4x CPU throttling, Edge as `CHROME_PATH`, median of 5), all three builds re-measured back to back on 2026-10-05: before #72 `/do` 611 ms / Home 557 ms; after #72 (ritual overlay mounted only while open, Sentry tracing stripped from the browser bundle, no rail tooltips, store hydrated with the server's settings) ~476 / ~476 ms; with the React Compiler (`reactCompiler: true`, Babel plugin) ~400 / ~411 ms. Runs vary by ±25 ms, so compare medians of builds measured in one sitting.
  - **Windows: check for leftover browsers before trusting a number.** chrome-launcher's EPERM also left every run's headless Edge running (942 processes and 2.5 GB of temp profiles after two days); they loaded the machine and inflated #72's first figures (reported as 589 → 422). `lighthouse-authed.mjs` now stops them after each run.
  - **Measure the ordinary load.** The script seeds the test account with today's rituals done (`--rituals-done`); without that a ritual opened 2 s into every measured load and was counted as page cost. `--ritual-due` measures that case on purpose (442 ms on `/do`).
  - **What's left** (2026-10-10, `main` after #118): `/do` 315 ms and Home 357 ms TBT (2026-10-06: ~295 / ~400). Home renders on the server too (see *Timezone*): its blocking time didn't move (the same render moved into hydration) but its **Speed Index went 3.0 → 2.3 s**, the dashboard showing with the page instead of after a skeleton; `lighthouse-authed.mjs` prints Speed Index for this reason. Remaining: start-up module evaluation (~110 ms on `/do`, ~61 ms of it Next.js/React; app-controllable parts ~10 ms: `lucide-react` and Supabase's cookie parsing; `pino` no longer reaches the browser: `next.config.ts` aliases it to `src/lib/pino-browser.ts` there, and the server keeps real pino), and style/layout before first paint (counts toward FCP, not TBT). Measure on a free port: a `next start` from the main checkout on :3000 makes Playwright's `reuseExistingServer` test that code instead.
  - **Progressive hydration** (2026-10-11): React hydrates everything outside a Suspense boundary as one long task, and each boundary as its own. The shell's `MobileTopBar`, `Sidebar` (hidden on phones, yet hydrated), `MobileDrawer` and `BottomNav` each sit in a `<Suspense fallback={null}>` in `(app)/layout.tsx`, and every Do section (`Column` in `DoView`) has one too. None of them suspend, so the server HTML is unchanged, and a tap on a not-yet-hydrated region hydrates it first. A/B against `main`, alternating builds, medians of 5 per round: `/do` TBT 300/310 → 235/254 ms, Home 378/324 → 295/266 ms; LCP and Speed Index unchanged. Boundaries around Home's four dashboard sections measured no further gain, so they weren't kept. Don't remove these boundaries; check a new shell region or long list for one.
  - **Profiling a load:** to find what a long task is, build with browser source maps, CPU-profile the page load in Playwright (CDP `Profiler`, 4x CPU, Lighthouse's mobile network), and map frames through each chunk's `sourceMappingURL` (Turbopack names maps differently from chunks). Findings 2026-10-11, at 4x: React hydration was most of it; then the first `Intl.DateTimeFormat` (~65 ms, any locale, inherent to showing dates), `tailwind-merge` building its tables on the first `cn()` (~25 ms), creating the Supabase client (~26 ms) and Sentry's deferred init (~60 ms, after load).
  - **Tried and measured worse, don't retry blindly:** loading framer-motion's `domMax` with the page instead of via `LazyMotion`'s async loader (`/do` 400/384 → 537/467 ms: the parse costs more than the re-render it saves), and fetching it at idle or first interaction (`/do` 445/478). Hand-memoising the rail's `NavRow`s (no gain; the React Compiler covers it). Fetching the Capture, Search and Settings panels at idle a few seconds after load (`/do` 137/126 → 242/248 ms, Home 154/153 → 231/246, 2026-10-13): evaluating their chunks lands inside the measured window; Settings is its own page now, fetched on hover/focus of its links.
  - **Lighthouse on Windows, 2026-11-07:** Edge stopped launching (`waiting for dynamic debugging port`). Point `CHROME_PATH` at Playwright's Chromium instead (`require("playwright").chromium.executablePath()`). It reads higher than the Edge figures above (`/do` ~220 ms on both Next 16.3.8 and 16.4.5, alternating builds, `benchmarkIndex` ~2700), so only compare numbers taken with the same browser.
  - **Fonts:** only Inter and Newsreader are preloaded (both on every first screen). JetBrains Mono has `preload: false`: preloading it on every page for text no first screen shows cost ~90 ms of TBT and 0.2–0.3 s of LCP.
- **Anything that server-renders hidden and waits for JS to show will wreck LCP.** The (app) template used to render every page at `opacity: 0` until framer-motion loaded (6.3 s of render delay on `/do`). Page entrances are CSS now; keep them that way.
- `/login` initial JS was 202.9 KiB gz under `next build` + `next start` before the 2026-10-02 Google-only rewrite; see the 2026-10-02 network-idle figure above (237.6 KiB, a broader measure). `perf-budgets.json` measures a webpack ANALYZE build, which reads lower.
