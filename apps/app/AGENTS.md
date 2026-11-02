This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Family Story UI/UX references

Before changing user-facing screens, read [`../../docs/design/README.md`](../../docs/design/README.md), [`../../docs/design/product-requirements.md`](../../docs/design/product-requirements.md), and [`../../docs/design/design-language.md`](../../docs/design/design-language.md). The Expo app applies the Watercolor Garden palette and fonts; original garden illustrations are still pending. Use [`../../docs/design/design-tokens.json`](../../docs/design/design-tokens.json) with its source labels, and check the design archive for available assets before creating new ones.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

This repository uses pnpm (`pnpm-lock.yaml`). Run Expo commands through the local project CLI with `pnpm exec`; use `pnpm dlx` for one-off CLIs such as EAS.

```bash
pnpm exec expo install <package>  # resolves an Expo SDK-compatible version
pnpm start                       # start the dev server
pnpm lint                        # lint
pnpm exec tsc --noEmit            # typecheck
pnpm dlx expo-doctor              # diagnose dependency and config issues
pnpm exec expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `pnpm dlx eas-cli <command>`; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `pnpm exec expo run:ios` or `pnpm exec expo run:android` locally, or `pnpm dlx eas-cli build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## testIDs

Place testIDs on pressable controls, never their containers. IDs must be unique per screen and contain no characters requiring selector quoting. Reader row controls use `readers-row-<status>-<role>-<sanitizedRowId>`, with status `active`, `pending`, `expired`, `declined`, or `removed`. Replace characters outside `[A-Za-z0-9_-]` with `-`; when different IDs sanitize to the same value, append a stable hash of the original ID to disambiguate. View Stories uses `view-reader-stories-<sanitizedRowId>` and resend uses `readers-row-pending-resend-<sanitizedRowId>`, with the same collision handling. Prompt controls retain `readers-row-active-keep`, `readers-row-active-confirm-remove`, `readers-row-pending-keep`, and `readers-row-pending-confirm-cancel`. Callback IDs include `callback-invited-title`, `callback-ready-title`, `callback-record-story`, `callback-open-bookshelf`, `callback-ready-library`, `callback-accept`, and `callback-back-to-library`; title IDs identify headings.
