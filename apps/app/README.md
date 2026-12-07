# Family Story Expo app

This TypeScript app uses Expo Router on **Expo SDK 58** (React Native 0.88). The browser prototype remains at the repository root; see the root [README](../../README.md) for both run flows.

## Start the app

Use Node.js 22 (matching CI and the repository's `.node-version`) and
[pnpm](https://pnpm.io/), then run:

```sh
pnpm install --frozen-lockfile
pnpm start
```

Use `pnpm web` to start the web target, `pnpm android` with Android Studio, the Android SDK, and a configured emulator, or `pnpm ios` on macOS with Xcode and an iOS Simulator. A physical Android or iOS device can connect through Expo Go while the development server is running.

Routes are in `src/app/`.

For the runtime map, repository boundary, and recording-to-publication flow,
see the [app architecture guide](../../docs/architecture/app-runtime.md).

On web, Supabase auth stores the session in the browser's `localStorage`
(via AsyncStorage). Any same-origin XSS can read that session and steal the
auth tokens — treat XSS on the hosted web origin as session compromise.
This is weaker than native SecureStore and is accepted for the preview web
target; there is no cookie-based session migration planned.

## EAS build gate

`eas.json` manages build numbers remotely (`appVersionSource: "remote"`) and auto-increments preview, internal TestFlight (`testflight`), and production builds. The `testflight` profile is for TestFlight testing only (it uses the `preview` EAS environment with `EXPO_PUBLIC_MUX_UPLOAD=on` and EAS Update channel `testflight`, and never submits to App Store review). Do not run a `production` build or App Store release until every item in the hosted-project gate checklist in [the Supabase guide](../../supabase/README.md) is MET.

## Web UI tests (Playwright)

From `apps/app`, install Chromium, build the local and hosted mock variants, then run the suite:

```sh
pnpm exec playwright install chromium
pnpm run e2e:build
pnpm run test:e2e
```

Run one viewport with `pnpm run test:e2e -- --project phone-390` or a behavior row with
`pnpm run test:e2e -- --grep @DB-01`. The tests use synthetic data and a per-test mock;
all requests outside the three local test servers and local mock are blocked. See the
[row mapping](e2e/ROW-MAPPING.md) for final row coverage, web-limited cases, and known fixmes.
