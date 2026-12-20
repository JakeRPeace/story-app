<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/storytime-logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/storytime-logo.svg">
    <img src="assets/brand/storytime-logo.svg" width="160" alt="Storytime logo: two birds in chair blue and chair tan forming an open book">
  </picture>
</p>

<h1 align="center">Storytime</h1>

<p align="center"><em>Stories from loved ones</em></p>

<p align="center"><strong>Expo app in development, plus an interactive prototype</strong> &nbsp;·&nbsp; Built around the moments families want to keep.
</p>

---

## Stories that travel between generations

Storytime gives grandparents, relatives, and family friends a simple way to share a favorite book or a story of their own. A Parent gathers those recordings on a child's Bookshelf, ready for story time together—nearby or far away.

**Choose a book or prompt → record a Story → save it to a Bookshelf → read and watch together.**

This repository contains the Expo app in development ([apps/app](apps/app/)) and a clickable, browser-based prototype of the experience in `dist/`. The prototype holds earlier flow explorations; where it differs from the [PRD](docs/design/product-requirements.md) or the app, the PRD wins.

## Explore the prototype

- **Reader journey:** follow Grandma's invitation, choose a book or personal-story prompt, then step through recording, review, and upload states.
- **Storytime journey:** see a new-Story notification, browse a Bookshelf, open a Story, and continue to the next one.
- **Bookshelf setup:** explore the Parent flow for creating a Bookshelf and managing Readers.

The start page presents the three journeys. Choose one to begin; you can switch journeys at any time.

## Run it locally

### Browser prototype

You need [Node.js](https://nodejs.org/) and a modern browser. No package install is needed for the prototype.

```sh
node server.cjs
```

Then open [http://127.0.0.1:4173](http://127.0.0.1:4173). You can also open `dist/index.html` directly.

### Expo app

The Expo app lives in `apps/app/` and targets **Expo SDK 58** (React Native 0.88) so current App Store / Play Store Expo Go can open it. You need [Node.js](https://nodejs.org/) and [pnpm](https://pnpm.io/).

```sh
cd apps/app
pnpm install --frozen-lockfile
pnpm start
```

From the Expo development server, open the app with Expo Go on a device, or use the platform commands:

```sh
pnpm android
pnpm ios
pnpm web
```

Android emulator use requires Android Studio, the Android SDK, and a configured emulator. An Android phone can open the development server in Expo Go. For iOS, use Expo Go on a physical iPhone; running the iOS Simulator or building iOS locally requires macOS and Xcode. Web runs in a modern browser.

### Check the Expo app

Run these checks from `apps/app/` after installing dependencies:

```sh
pnpm lint
pnpm exec tsc --noEmit
pnpm test:sweep
```

These run linting, TypeScript type checking, and the app's regression test scripts.

## What the prototype includes

- Book search and manual book entry
- Personal-story prompts and first-time recording tips
- Recording countdown, pause, finish, discard, and review flows
- Re-recording and simulated upload failure with retry
- Parent notifications, Bookshelf playback, and next-Story or end states
- Reader management and sharing Stories between Bookshelves

## What is simulated

This is a session-only prototype. It does not capture or play real video. Sign-in, invitations, camera and microphone access, notifications, playback, and uploads are demonstrations only. There is no backend or durable storage, and refreshing the page clears prototype changes. Optional photo selection is a demonstration input.

## Project map

```text
.
├── assets/
│   └── brand/       # Storytime README logo and earlier prototype asset
├── archives/        # Packaged prototype snapshots
├── docs/            # Product, design, architecture, and project workflow
├── dist/            # Browser prototype and hosting output
│   ├── assets/
│   │   └── design/  # UX reference used by the prototype
│   └── story-app-logo.png
├── apps/
│   └── app/          # Expo Router app (TypeScript) and current brand icon/assets
├── scripts/         # Prototype check script
├── .openai/         # Hosting configuration
└── server.cjs       # Local preview server
```

## Product and design references

- [Documentation index](docs/README.md)
- [Design archive, visual direction, and tokens](docs/design/README.md)
- [MVP product requirements](docs/design/product-requirements.md)
- [Selected Watercolor Garden visual direction](docs/design/design-language.md)
- [Machine-readable design values](docs/design/design-tokens.json)
- [Platform and architecture recommendation](docs/architecture/platform-recommendation.md)
- [Pre-implementation decision register](docs/architecture/decision-register.md)
- [Implementation tracking guide](docs/implementation-tracking.md)
- [18-screen UX reference](dist/assets/design/ux-reference.png)
- [Prototype check script](scripts/prototype-check.cjs)
- [Browser prototype maintenance notes](docs/development/browser-prototype.md)

<p align="center">
  <a href="dist/assets/design/ux-reference.png">
    <img src="dist/assets/design/ux-reference.png" width="900" alt="Storytime's 18-screen Reader and Parent story time experience reference">
  </a>
</p>

> **Note:** This image is an early visual reference, and parts of its copy and styling are out of date. Where it differs from the [PRD](docs/design/product-requirements.md), the PRD wins. Screen 15 still shows the old Bookshelf tagline; the approved line is "Stories from loved ones" (PRD §9.4; see also the [design language](docs/design/design-language.md)). Screen 12's "You can close the app" is not an MVP promise; follow A-06 and the PRD's current upload guidance.
