<div align="center">
  <img src="public/icon.svg" alt="" width="80" />
  <h1>Presense</h1>
  <p><b>Empty your head, pick what fits, and actually start.</b></p>
  <p>
    <a href="https://getpresense.vercel.app/"><b>Try it</b></a> ·
    <a href="#run-it-yourself">Run it yourself</a> ·
    <a href="https://github.com/mzaman001/Presense/issues">Report a bug</a> ·
    <a href="#contributing">Contribute</a>
  </p>
  <p>
    <a href="https://github.com/mzaman001/Presense/actions/workflows/ci.yml"><img src="https://github.com/mzaman001/Presense/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  </p>
</div>

<br />

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/home-dark.webp" />
    <img src="docs/assets/home-light.webp" alt="Presense Home: a morning greeting, today's focus task with its first step and a Start session button, and a summary of the week" />
  </picture>
</p>

Most task apps are good at storing things and bad at the moment that matters: starting. Presense is a calm, personal planner built around three steps: get everything out of your head, choose a day that fits the hours you actually have, and begin the next thing without ceremony.

- **No guilt.** Unfinished work rolls over, and there are no streaks to break.
- **No nagging.** The only notifications are the ones you ask for, at the time you chose.
- **No AI in the loop.** Your words are parsed in your browser by plain rules, never sent to a model.

## Capture

Type the way you think. *"Call Sam about the lease tomorrow at 2pm"* becomes a task due tomorrow at 2 PM. Dates, repeats and where you put things are picked up as you type. Captures survive a dropped connection, and you can speak them or send them from any app's share sheet.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/capture-dark.webp" />
    <img src="docs/assets/capture-light.webp" alt="Quick Capture turning “Call Sam about the lease tomorrow at 2pm” into a Do task due tomorrow at 2:00 PM" />
  </picture>
</p>

## Plan

A morning and evening ritual walks you through what's on your mind, what's left over, and what to carry, reschedule or let go. Your day is measured against the hours you actually have, so you find out it's too full before the afternoon does.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ritual-dark.webp" />
    <img src="docs/assets/ritual-light.webp" alt="The morning ritual asking “What’s on your mind?”, with two thoughts already sorted into Do" width="640" />
  </picture>
</p>

## Start

Start any task to see just that task and its first step, nothing else. Set a 2, 5 or 10 minute timer, or a full focus session, only if you want one. When something keeps getting put off, Presense quietly asks *"What's in the way?"* instead of sending another notification.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/focus-dark.webp" />
    <img src="docs/assets/focus-light.webp" alt="The focus view: one task, its first step, and optional 2, 5, 10 or 25 minute timers" />
  </picture>
</p>

**Reminders** are opt-in: tap "Remind me" on a task, or turn on a nudge for your morning and evening ritual (skipped if you've already done it). They arrive as real push notifications on desktop and Android, even with the app closed. A task reminder opens straight to *Start* or *Later*.

## Spaces

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/space-inbox-dark.webp" />
        <img src="docs/assets/space-inbox-light.webp" alt="The Inbox with five unsorted captures" />
      </picture>
      <p><b>Inbox</b> · Captures you haven’t sorted yet, waiting until you’re ready.</p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/space-do-dark.webp" />
        <img src="docs/assets/space-do-light.webp" alt="Do, showing today’s tasks with first steps, categories and a recurring run" />
      </picture>
      <p><b>Do</b> · Tasks by deadline, with first steps, checklists and repeats.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/space-think-dark.webp" />
        <img src="docs/assets/space-think-light.webp" alt="Think, showing four note threads with the garden redesign pinned" />
      </picture>
      <p><b>Think</b> · Running threads of notes for ideas that aren’t tasks yet.</p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/space-remember-dark.webp" />
        <img src="docs/assets/space-remember-light.webp" alt="Remember, listing where the spare key, passport and winter tyres are kept" />
      </picture>
      <p><b>Remember</b> · Where you put things, so you don’t have to remember.</p>
    </td>
  </tr>
</table>

## Everywhere you are

- **Installs as an app** on desktop and phone, and keeps working offline.
- **Syncs live** across your devices.
- **Follows your timezone** automatically when you travel, or stays on one you pick.
- **Light and dark**, or follow your system.

## Your data

- Sign in with Google; there's no password to leak.
- Anything you delete stays in the trash for 30 days, then it's gone for good.
- Export everything as JSON, or delete your account and all of it, from Settings.
- No ads and no analytics trackers. Crash reports and page-speed numbers go to [Sentry](https://sentry.io) so bugs get fixed.
- Signing out unsubscribes the device from reminders, and none of your tasks are kept in the browser's offline cache.

## Keyboard

| Key | Action |
|---|---|
| <kbd>C</kbd> or <kbd>N</kbd> | Capture |
| <kbd>Ctrl</kbd> <kbd>K</kbd> or <kbd>/</kbd> | Search |
| <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd> | Inbox, Do, Remember, Think |
| <kbd>6</kbd> | Home |
| <kbd>Esc</kbd> | Close whatever is open |

## Run it yourself

You need **Node.js 22+** and a free [Supabase](https://supabase.com) project with the Google auth provider enabled.

```bash
git clone https://github.com/mzaman001/Presense.git
cd Presense
npm install
cp .env.example .env.local        # add your Supabase URL and keys
npx supabase link --project-ref <your-project-ref>
npx supabase db push
npm run dev                       # http://localhost:3000
```

In Supabase → Authentication → URL Configuration, add `http://localhost:3000/auth/callback` to the Redirect URLs, or Google sign-in will bounce you back to the Site URL.

That's enough to use the app locally. Reminders, repeating tasks and emptying the trash run as Supabase Edge Functions on a schedule, which need a few secrets in Supabase and Vault; production also needs Upstash Redis for rate limiting. [Deploying your own](docs/project/ARCHITECTURE.md#deploying-your-own) walks through all of it.

## Built with

[Next.js](https://nextjs.org) · [React](https://react.dev) · [Supabase](https://supabase.com) (Postgres, Auth, Realtime, Edge Functions, pg_cron) · [Tailwind CSS](https://tailwindcss.com) · [TanStack Query](https://tanstack.com/query) · [chrono-node](https://github.com/wanasit/chrono) · [Serwist](https://serwist.pages.dev) · Web Push

## Contributing

Issues and pull requests are welcome. Start with [`AGENTS.md`](AGENTS.md): it covers the architecture, the rules, and the quality bar. [`docs/project/ARCHITECTURE.md`](docs/project/ARCHITECTURE.md) maps the routes, data and background jobs.

Every change has to pass the same checks CI runs:

```bash
npm run lint          # 0 errors
npx tsc --noEmit
npm test
npm run build
npx playwright test   # login accessibility (Axe) and smoke tests
```

CI also holds each page to a JavaScript size budget, so a change that makes the app noticeably heavier fails the build.

## License

[MIT](LICENSE)
