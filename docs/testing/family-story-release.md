# Family Story release readiness

Use this checklist for a synthetic-data TestFlight candidate. It is a repeatable
verification plan, not evidence that any check has passed. Record build number,
commit, device/OS, date, operator, pass/fail, and sanitized issue IDs. Do not
record family names, story text, media URLs, sign-in links, secrets, screenshots,
or recordings in the release report. Keep the hosted production gate closed
until every blocker below is cleared.

## Repeatable candidate workflow

1. Confirm the intended EAS project, `testflight` profile, preview environment,
   hosted synthetic-test account, and current commit. Review the build profile
   and EAS environment variable *names* without printing values. Never put a
   credential in a command, report, or shell trace.
2. Build with the official EAS CLI from `apps/app`:

   ```sh
   pnpm dlx eas-cli login
   pnpm dlx eas-cli build --profile testflight --platform ios
   pnpm dlx eas-cli build:list --platform ios --limit 5
   ```

   Wait for the build to finish and inspect its project, profile, commit, and
   artifact metadata. Use the Expo dashboard or authenticated CLI to create or
   obtain a signed, private artifact URL with the shortest practical expiry.
   Keep it in the authorized operator session; do not paste it into chat, docs,
   issues, or logs. Do not make a screenshot of the URL or build dashboard.
3. For simulator coverage, build an iOS Simulator-compatible artifact using
   the repo's simulator profile (confirm `ios.simulator: true` in `eas.json`),
   then install it on an iOS Simulator from the private artifact using the
   documented EAS download/install flow. Simulator coverage does not replace
   physical-device checks. The previously uploaded run.cloud simulator asset
   `family-story-ios-sim-1.0.0` is historical only; rebuild from the current
   commit because the app icon/name have changed.

   For run.cloud, follow its [iOS simulator guide](https://docs.run.cloud/ios/run-simulator).
   Use an already authorized session and avoid creating billable resources or
   incurring new spend. Treat the browser stream's `session.url` as a signed
   private control credential: it can control and end the simulator session.
   Keep it in the private operator session; never publish it in chat, docs,
   issues, logs, or screenshots. In a `finally` cleanup path, release the
   simulator with `runcloud ios delete <session-id>`.

4. Submit the exact intended TestFlight build by its build ID; do not use
   `--latest`, which can select the simulator build or another artifact:

   ```sh
   pnpm dlx eas-cli submit --profile testflight --platform ios --id <build-id>
   ```

   In App Store Connect, release the build to the internal synthetic tester
   group. TestFlight submission is not contingent on completing TestFlight
   testing first; run device checks on the submitted candidate. This submission
   is separate from production web, database, Edge Function, and App Store
   releases; each has its own reviewed deploy step.
5. Repeat the checklist on the exact candidate build. A code change requires a
   new build and another pass of affected checks. Save only sanitized outcomes.

## Manual candidate checks

Use synthetic accounts, books, and clips only. For hosted media, follow the
synthetic preview restrictions and authorization in the hosted runbook.

- **iOS auth and links:** Install fresh. Open a sign-in link with the app
  terminated (cold) and already open (warm); confirm the correct account,
  session persistence after force-quit/relaunch, sign-out, and reauthentication.
  Verify universal-link routing and the custom-scheme browser fallback, including
  returning from the browser without losing the pending sign-in. Confirm an
  unrelated account cannot inherit the session.
- **Reader acceptance:** From a synthetic Parent account invite a second
  synthetic inbox, accept as that address, and verify the Reader sees only the
  intended bookshelf and can play its published story. Check expired/invalid
  link and wrong-address behavior. Do not invite real people.
- **Permissions:** Deny camera and microphone separately, then retry after
  granting access in Settings. Confirm the app explains the blocked action and
  recovers without a crash or losing an existing draft.
- **Recording and recovery:** Record a long synthetic story (target 15+ minutes),
  pause/resume repeatedly, background/foreground, lock/unlock, and simulate an
  interruption. Force-quit/relaunch and verify recoverable draft/upload state,
  correct segment order, no duplicate publication, and safe retry. Repeat with
  low device storage; confirm a clear failure and retained recoverable work.
- **Account isolation and playback:** Sign out of account A, sign in as synthetic
  account B, and verify A's private stories and playback are absent. Verify
  buffering, playback after app restart, and access denial for an unrelated
  account.
- **Removal and backup:** Remove/unlink a synthetic story and verify it leaves
  the relevant library and is not playable through stale views. Confirm media
  is excluded from device backup and deletion/restore behavior matches the
  documented retention window.
- **Accessibility and platform:** Increase iOS text size to the largest
  practical setting and check key flows for clipping/usable controls. Enable
  Reduce Motion and confirm transitions respect it. Check current supported iOS
  version and at least one older supported device; exercise web in current
  Safari, Chrome, and Firefox, including keyboard navigation and browser auth
  fallback.

## Automated checks and evidence

Automation should cover deterministic local behavior: typecheck/lint/export,
production-build gate, auth/deep-link parsing, recording state and retry,
player routing, and mocked Edge Function contracts. Run the repository's
documented scripts for the candidate commit and record command names plus
sanitized exit status. Automated or mocked success is not hosted, device,
permission-dialog, accessibility, or real media proof. Keep those manual checks
separately identified. No live results are asserted by this checklist.

## Release blockers

Do not open production or accept real family data until all are verified and
recorded:

- **SQL and hosted schema:** Reconcile actual migration history against every
  current migration; inspect the reviewed dry run; run all current SQL/RLS suites
  on a disposable local database and the authorized synthetic hosted project.
  Verify Storage isolation, deletion, publication, picker/title rules, and
  current migration-specific assertions. Never reset a hosted database or
  blindly repair migration history. See [production readiness](../operations/production-readiness.md).
- **Hosted services:** Verify the intended project and region, deployed function
  revisions/configuration, Auth redirect allowlist and confirmation behavior,
  cleanup schedule/credential and successful synthetic sweep, media signing,
  backup/restore plan, and alerts. Keep production's build gate closed during
  preview verification. See [hosted setup](../operations/testflight-and-hosted-setup.md)
  and [backup/restore](../operations/backup-restore.md).
- **Legal and privacy:** Obtain counsel/owner approval for processor terms,
  storage region and retention/deletion windows, privacy notices/consent, and
  incident/support ownership. Resolve open legal and privacy decisions (including
  A-08) before real accounts or media. Synthetic-only testing remains in force
  until approval is documented.
- **Release operations:** Review rollback, key rotation, data restore, support
  routing, and named on-call owners. Build/signing credentials stay in approved
  secret stores.

Deployments are separate approvals/actions: database migrations, Edge Functions
and schedules, hosted web/association links, TestFlight submission, and the
production App Store build/release. Review each target and its rollback plan
independently; passing TestFlight does not deploy or authorize another target.
