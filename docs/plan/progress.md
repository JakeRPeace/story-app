# Progress tracker

## Parent settings

- **Status:** On master.
- **Result:** Parents get a Bookshelf gear button and Parent Settings. They can add a child, edit a child’s name and preset avatar, and upload, replace, or remove a private child profile photo. Photos are resized on device, EXIF/GPS is stripped before upload, and only the owning Parent and active Readers can read the current photo through a short-lived signed URL. Shareable child invite links reuse Reader invitations without sending email; the web landing page shows the inviter, and the child name or photo only after the fragment token checks out. `EXPO_PUBLIC_READERS=on` still gates Reader management. Expo Go local demo mode can review children and explains that photo upload, invite links, and accepting a real link need hosted sign-in.
- **Validation:** The same tree passed local lint, typecheck, `test:sweep`, and Playwright (`151 passed`, `23 skipped`). CI on `ba915ff` passed app checks including Deno, Playwright, and synthetic SQL. Synthetic data only.
- **Review fixes:** Photo ids use `expo-crypto`. A replaced photo is unreadable and queued as `replaced`. Cleanup pages past 100 child photos. Share links use the email recipient caps and an empty allowlist blocks them. Dismissing the share sheet revokes the new link; web copies the link when sharing is unavailable and confirms Reader removal with `window.confirm`. The landing-page App Store button stays hidden until `FAMILY_STORY_APP_STORE_URL` is a real listing. EXIF/GPS stripping stays on the device.

## Expo SDK 58 upgrade (draft)

- **Status:** Draft PR in progress (branch `cursor/expo-sdk-58-upgrade-220d`), based on master `71528e2`.
- **Result:** `apps/app` bumped from Expo SDK 57 to SDK 58 (`expo@~58.1.1`, React Native 0.88.1, React 19.3.0) with `pnpm exec expo install --fix`. Applied SDK 58 migrations: `File.write` → `writeSync` for verified local stages; `beforeRemove` → `usePreventRemove` for Record leave-guard and Story Player back; kept `web.output: "static"`; added SDK 58 config plugins (`expo-image`, `expo-status-bar`, `expo-web-browser`). Optional `story-media-backup` still loads through `requireOptionalNativeModule` and degrades in Expo Go. Did not add `expo-dev-client` (Expo Go path remains). Auth redirect allowlist unchanged; Expo Go stays local/demo auth only because `auth-redirect.ts` rejects `exp://`.
- **Docs:** README, `apps/app/README.md`, `docs/plan/current-state.md`, and this entry name SDK 58.
- **Playwright local export:** SDK 58 `expo export --dev` hashes async chunks with an empty digest, so same-basename routes (`index`, `[id]`) overwrite and throw `Requiring unknown module`. Local e2e uses a production web export with `EXPO_PUBLIC_AUTH_PROVIDER=local`. DevLogin / sample clip keep an **inline** Metro gate (`__DEV__ || AUTH_PROVIDER === 'local'`) so hosted exports strip them; a helper function broke DCE and left the panel in hosted bundles.
- **App checks follow-ups:** (1) Node harness stubs for a brief `@/lib/local-dev-tools` import on `efa0b8f`. (2) On `1ac99c3`, `check:dev-login` failed because SDK 58 no longer embeds `components/dev/` / `dev-identities` path strings — script now greps `familystory-dev-login-sentinel` and `Sign in as demo` only; local/`CI` `check:dev-login` green on `7543065`.
- **Playwright EXP-05:** On `7543065`, only EXP-05 failed — after opening another Bookshelf, `getByRole('link', { name: 'Record a Story' })` matched the still-mounted hidden Library link. Helper now uses `library-record-story` / `record-story` testIDs.
- **Validation (local):** `tsc --noEmit`, `expo lint --max-warnings 0`, `expo-doctor` (20/20), full `test:sweep` including storage-crash and 126 Deno function tests, `expo export --platform web`, prototype check, and SECURITY DEFINER audits passed. `pnpm run check:dev-login` OK. EXP-05 phone-390 passes locally after the selector fix. Docker SQL suite not available here (CI runs it). Synthetic data only; nothing against hosted Supabase/Mux; no device run.

## End-to-end functionality batch (branch `claude/practical-ptolemy-2f9rls`)

- **Status:** In progress; draft PR #85, not reviewed by Beatrix, Eiko or Freya.
- **Result:** Camera recordings can publish to hosted Storage behind `EXPO_PUBLIC_CAMERA_UPLOAD=on` (off by default; web stays sample-only; limits are 20 segments of 50 MiB each). The Book or Personal Story selection rides onto the finished Story locally and, through migration 0018, on the hosted Storage path; Mux-path Stories stay `personal`. `mux-upload` reads `MUX_UPLOAD_ALLOWED_PROJECT_REFS` and `MUX_TEST_MODE`; the origin override reaches `mux-upload-status`, `mux-playback-token` and `story-cleanup`; an over-long Mux asset marks the upload errored. Story page, Story card and Your Library layout fixes at phone width.
- **Validation:** `tsc --noEmit`, `expo lint --max-warnings 0`, the changed node test scripts and Deno function tests (109 passed) pass. Migration 0018 and `supabase/tests/story-selection-metadata.sql` have not been executed (no Postgres image available in the session). Playwright and the full sweep were not re-run after these changes. Synthetic data only; nothing run against hosted Supabase or Mux; no device run.
- **Mux follow-up (same PR):** a single-file camera recording with `EXPO_PUBLIC_MUX_UPLOAD=on` streams from disk to Mux (expo-file-system `UploadTask`, binary PUT), bounded by the recorder's 30 minute budget instead of 50 MiB; the publication wait is 20 minutes for camera files; migration 0019 carries the Book or Personal Story selection through `prepare_mux_story_upload` and `finalize_mux_story_upload`. Multi-segment recordings (a pause or interruption) still use Storage at 50 MiB per segment. CI's SQL job passed with 0018 at `8e40da9`; 0019 and `supabase/tests/mux-story-selection.sql` are first executed by CI on the commit that adds them. The streamed upload has not run on a device or against Mux.
- **Long recordings (same PR; Jake, 2026-12-03):** the recorder requests 4 Mbps instead of 10 Mbps, so a 30 minute Story is about 1 GB. With `EXPO_PUBLIC_MUX_UPLOAD=on`, every camera segment streams to Mux as its own asset (up to 20, sharing the 30 minute byte budget); migration 0020 adds the service-only `story_mux_segments` table and segment-aware `prepare_mux_story_upload`, `finalize_mux_story_upload` and `fail_mux_story_upload`, and the Story publishes once every segment is ready and the summed duration is at most 30 minutes. `mux-playback-token` returns an ordered `sources` list and the player plays the segments in order; `story-cleanup` removes every segment asset. Single-asset requests keep their original shape. Checks: `tsc`, lint, the changed node scripts and 126 Deno tests pass; 0020 and `supabase/tests/mux-story-segments.sql` are first executed by CI; sequential HLS playback is not yet run in a browser or on a device, and nothing is run against Mux.
- **Remaining:** Freya review of the upload flag and 0018 to 0020; deploy 0018, 0019 and 0020 before the functions and client from this branch; set `MUX_TEST_MODE=off` for recordings over 10 seconds; device run of streamed upload and multi-segment playback; a replaced failed segment's old Mux asset is removed only when the Story is deleted; add the new variable names to the `.env.example` files.

## Review high/medium fixes (PR #83)

- **Status:** draft (branch `cursor/review-high-medium-fixes-8ebf`, based on master `3893c36`).
- **Result:** Hosted Library remote cache clears after delete/rename/restore so other screens do not keep a stale 45s snapshot; in-flight fetches started before a write are not reused; Mux `mux-upload-status` polling fails fast on permanent errors (including auth 401 and other 4xx/501) and retries only transient failures; A11Y-02 asserts 44×44 on Readers/Invite via shared `HeaderBackButton`; Library Recently Deleted focus refresh no longer re-fires on hosted SWR repository identity churn (LIB-14); TTL-05 clears RN Web title inputs with select-all + Backspace.
- **Validation:** `tsc --noEmit`, `expo lint --max-warnings 0`, `test-library-remote-cache.mjs`, `test-use-app-stories.mjs`, and Mux poll coverage in `test-supabase-story-mappers.mjs` are run on this branch. Synthetic fixtures only; no hosted Supabase or Mux; ids-only logs.

## Post-#79 follow-ups (PR B)

- **Status:** merged as PR #81 on 2026-11-02 at `3893c36` (branch `vivi/post-79-batch`, based on master `7760b68`).
- **Result (scope labels only; no reviewer activity or clearance is claimed):**
  - Freya area: migration 0017 normalizes deleted Story titles with the app fallback rules and preserves authenticated-only execution; synthetic SQL coverage checks prompt/book fallback selection, whitespace/control cleanup, the 60-character cap, and function security.
  - Beatrix area: Parent removal confirmation uses the displayed fallback title; native app-start invitation cleanup preserves callback-route invitations and clears invalid entries outside that route; self-invite server copy and Deno assertion use the decided message.
  - Eiko area: DB-22/INV-17, expiry warnings, Recently Deleted, exact Library counts, decided invite copy, and tap-target coverage are automated or clocked as applicable. Apostrophe matchers require curly copy except the legacy server resend response; the CI report exposes flaky outcomes.
  - Garnet area: product copy, terminology, roadmap decisions, PR #79 merge references, migration release steps, and ROW-MAPPING notes/counts match the implemented behavior. Recently Deleted remains hidden when empty.
- **This review-fix batch:** A11Y-02 measures the Readers screen's Bookshelf Back link by element identity with its own expected `test.fail`; app prompt and Book title fallbacks share migration 0017's normalization and 60-character code-point cap with unit coverage; SQL adds an emoji character-versus-byte cap check and a PUBLIC EXECUTE check; release wording requires 0016 before `story-cleanup` and applies 0017 with the release; Parent-erasure citations record Zidane's relay, quoted UI copy uses curly apostrophes, and `upload-artifact` is pinned to the v4.6.2 commit SHA.
- **Validation:**
  - From `apps/app`, `pnpm exec tsc --noEmit`: passed.
  - From `apps/app`, `pnpm exec expo lint --max-warnings 0`: passed.
  - From `apps/app`, `node e2e/scripts/check-row-mapping.mjs`: passed (131 rows; automated=94, clock=9, web-limited=11, not built=6, doc-conflict=0, fixme=9, partial=1, dropped=1; test.skip=14, test.fixme=9, test.fail=2; expected skipped outcomes=23).
  - From `apps/app`, `node scripts/test-supabase-story-mappers.mjs`: passed.
  - From the repository root, `git diff --check`: passed; `git status --short -- dist` was empty; `git diff --stat 7760b68 -- supabase/migrations/0016*` and `git diff --stat -- supabase/migrations/0017*` were empty.
  - `CI=1 pnpm run test:e2e`, the Docker RLS suite, and `pnpm run test:sweep` are run by Vivi outside the sandbox and recorded in the PR description; they were not run in this sandbox.
  Synthetic fixtures only; no hosted Supabase or Mux runs; `dist/` untouched; no device or simulator run.

## Reader invitations: #77 follow-ups (PR A)

- **Status:** Draft (branch `vivi/p77-followups`, based on master `a33da06`, with Garnet's `garnet/drift-doc-fixes` docs merged).
- **Result:**
  - Freya: accept handler returns only `{ok}` for zero-link, re-accept and already-accepted cases; membership lookup filtered to `role='reader'`;
    callback epoch captured at handler start and checked on stored-token loads; pending invitation cleared before `signOut`
    (failed sign-out shows "We couldn’t sign you out. Try again."); Invite prefill cleared on unmount and on a different
    user's `SIGNED_IN`.
  - Freya: app-start cleanup removes expired or invalid invites on web and native; fresh invites survive only when Readers is on.
  - Freya: Delete + 30-day Restore in 0016 for creators of any role, per Freya’s design, with day-30 claim/requeue guards, a minimal list RPC, ids-only 90-day audit, and local soft delete plus app-start purge.
  - Garnet: retry buttons read “Try Again”; the days 11–13 expiry banner hides the duplicate draft row. Beatrix: UUID precheck, Bookshelf auth retry, and error states no longer show not-found.
  - Freya: `switchAccount` clears the pending invitation before auth-client loading and sign-out.
  - Beatrix: stale Readers list responses ignored (keyed by Bookshelf id + request version); flag-off skips the Bookshelf
    load; signed-in unknown Bookshelf and malformed Story id (22P02) show not-found; no-clip card gets "Try Again"
    (`story-player-no-clip-retry`) that reloads.
  - Eiko: stable sanitized Readers row testIDs (`readers-row-pending-resend-<rowId>`, hash suffix only on collision),
    pattern documented in `apps/app/AGENTS.md`; real `ReaderActionButton` render tests incl. Declined/Removed rows.
  - Garnet: curly ’ in not-found/error copy and story summary; Invite a Reader sublines in PRD terms; draft expiry banner
    (days 11–13) with "Finish Story" and draft row "Deleted in {n} days" / "Deleted tomorrow".
- **Validation:** Node 22; `tsc --noEmit`, `expo lint --max-warnings 0`, `deno check`, and the full `pnpm run test:sweep` pass. Docker RLS suite: all 12 suites pass locally.
  Synthetic data only; nothing run against hosted Supabase; dist/ untouched. No device or simulator run.
- **Review round on a199aa4:** corrected Story delete/restore states and copy, Recently Deleted loading and retry behavior, local backup recovery coverage, invitation cleanup coverage, and migration 0016 retention, requeue, and audit behavior; release steps now require 0016 before deploying `story-cleanup`.
- **Follow-up batch (2026-11-01):** “last-link removals are restored only by the removing Parent inline; this supersedes the 2026-10-16 owning-Reader restore.” (Jake, 2026-11-01, relayed by Cid) is cited in the last-link docs; soft delete writes a separate id-plus-removedAt removal marker (kept out of backups, written before the manifest); a backup restore rebuilds a marked Story only as Recently Deleted within 30 days and skips it after; tombstones still mean gone for good; the 15-minute `story-cleanup` schedule is required at release; the SQL deletion-list title fallback follows the app cards; the cleanup RPC receives `720 hours` for done-row retention, while audit events retain their 90-day policy.
- **Playwright fix batch (2026-11-01):** Master includes PR #80’s Playwright suite; INV-23 preserves the pending invite during auth-callback startup cleanup so the callback can show the unavailable message before clearing it; INV-20 enables Try Again after a failed list load; DB-04/DB-19/DB-20 expect the signed-in not-found state; A11Y-02’s former expected Back-link failure is closed on the review-fix branch by wiring `HeaderBackButton` on Readers/Invite.
- **Test scope caveat:** `test-pending-invitation.mjs` checks `callback.tsx`’s `switchAccount` call site by source wiring, and `test-signed-out-story-viewer.mjs` checks the Story route’s Player retry wiring by source; neither mounts its route. `test-story-title-owner.mjs` invokes the real Story and Library screen functions in a mocked React Native harness; it does not mount the Expo app.
- **Remaining:** Eiko S1, DRIFT-14 Parent notification, recorder orientation lock, Record Again.

## Reader invitations: follow-ups from #75 — draft PR #77

- **Status:** In progress, draft (branch `vivi/reader-invitations-followup`, based on master `8f4c2e7`, merged with master `f6b214e` and `85031db`).
- **Result:**
  - Expired, Declined and Removed rows on Readers no longer call resend. "Send a new invitation" (Expired/Declined)
    and "Invite again" (Removed) open Invite a Reader for that Bookshelf with the recipient's email and name prefilled
    (Garnet's decision, 2026-10-28). The prefill is an in-memory one-shot handoff keyed by Bookshelf (60 s expiry,
    cleared on sign-out); it never goes into the URL, route params or history. Pending rows still resend.
  - Legacy no-HMAC resend 409 copy: pending keeps "This invitation can't be resent. Cancel it and send a new
    invitation."; expired/declined now reads "This invitation can't be resent. Invite them again from Invite a Reader."
  - A stored pending invitation whose `expiresAt` is more than the 1-hour TTL in the future is rejected and removed
    (clock-skew/tamper guard).
  - Sign-out (Supabase and local providers) and Supabase `SIGNED_OUT` events (closing the deferred item from #75) bump an
    invitation epoch, wait for in-flight saves, then clear the pending invitation, so a callback save that resolves after
    sign-out cannot re-write it. "Use the invited email" re-saves with the current epoch.
  - Drift-register app fixes (Cid, 2026-10-28): DRIFT-09 personal prompt uses the child's name, else "A favorite
    memory together"; DRIFT-19 title placeholder "Give your Story a name"; DRIFT-05/05b child-named Readers subline,
    empty state and Invite heading/subline with neutral fallbacks ("Invite a Reader" stays the nav title); DRIFT-14 the
    expired-invitation button is relabelled "Go to Your Library" per Garnet (Oct 28) (no Parent notification); DRIFT-03 duplicate-invite
    409 now reads "An invitation is already waiting for this email. Resend it, or cancel it to send a corrected one.";
    DRIFT-01 acceptance shows "You’ve been invited to be a Reader! ❤️" (no child name before accepting), then a ready
    screen "You’re ready to read to {child}! ❤️" (fallback "You’re ready to read! ❤️") with Record a Story and Open
    Bookshelf. The child name and Bookshelf id come only from the accept response, which returns them only when the
    caller holds exactly one active Reader link on that invitation. Stable testIDs were added for Maestro.
- **Validation:** `tsc --noEmit`, `expo lint --max-warnings 0`, `pnpm run test:sweep` (includes the pending-invitation
  race/TTL tests and Readers UI checks) and Deno function tests (100/100). Synthetic data only; nothing run against hosted
  Supabase; dist/ untouched. No device or simulator run.
- **Remaining:** Garnet copy sign-off on the new 409 copy and prefilled Invite a Reader flow; Freya review of the
  callback and invite changes; whether to notify the Parent from an expired invitation (DRIFT-14, Jake's call).

## Process decisions and lead change — PR #76

- **Status:** Merged to master on 2026-10-28 at `f6b214e`.
- **Done in this PR:** `.codex/agents/*.toml` now name Cid as lead, ready-marker, Sol approver and report target, and state the Terra-default Codex rule; `zidane.toml` describes Zidane as portfolio lead above Cid. `.codex/config.toml` now sets `gpt-6.1-terra` at medium reasoning effort for the default model and subagents, with a comment on the Luna fallback above 75% usage.

## Reader invitation hardening before real recipients — PR #75

- **Status:** Merged to master on 2026-10-28 at `8f4c2e7`. The five real-recipient gates in [current state](current-state.md) remain open.
- **Result:**
  - Migration 0015 adds rolling limits, a pseudonymous HMAC send ledger,
    cooldowns, provider-failure refunds, and retention purge logic.
  - The handler adds stable idempotency, 429 handling, keyed recipient HMACs,
    allowlist enforcement, and uncertain delivery handling.
  - The app fixes callback/token handling, notices, and the Readers feature flag.
  - Docs record recipient gates, provider status, and operations.
- **Review fixes (2026-10-27, Freya/Beatrix/Eiko round):** keyed HMAC recipient key
  (`READER_INVITATION_RECIPIENT_HMAC_KEY`, fails closed); refunds only on a definite provider 4xx
  `not_sent` (never timeout/408/409/5xx); new staged batch after 3 sends; Bookshelf cap counted from
  the ledger; fifth gate (schedule `purge_closed_reader_invitations`); web invitation token captured
  and stripped in the app entry module before Expo Router reads the URL (never written back to URL or
  history; `?token=` stripped and ignored); native `#` fallback kept; legacy rows without an HMAC
  get a permanent "can't be resent" response; pending invitation storage cleared at app start
  (narrowed in recheck round 2, below).
- **Validation (local, 2026-10-27, synthetic example.com/example.net/resend.dev data only, nothing against hosted Supabase):**
  Docker RLS suite passed (every SQL file PASS, plus the parallel advisory-lock check
  `reader-invitations-parallel: PASS`; RLS forced on all 13 public tables). Deno function tests 98/98;
  `deno check` on all Function TS; `tsc --noEmit`; `expo lint --max-warnings 0`; `pnpm run test:sweep`;
  dev-login and prototype checks; web export probes with the Readers flag on and off (no token in the
  URL, history state, or storage); `git diff --check`. dist/ untouched. Gmail dot-folding has no
  automated test (synthetic-address rule).
- **Recheck round 2 (2026-10-28, Freya N1 + Eiko should-fix):** the web invitation capture is split into
  `web-invitation-capture.web.ts` (real code, every `window`/`location`/`history`/`addEventListener`/`localStorage`
  access guarded and all init inside `try`) and a side-effect-free native no-op `web-invitation-capture.ts` with the
  same exports, which fixes the native launch crash (`global.window = global` in React Native). App start now clears only
  malformed, invalid or expired pending invitations, so a cross-tab load of `/` or Back/Forward keeps a valid one (fixes
  the regression where Forward showed "We couldn't complete this sign-in link"). Sign-out (Supabase and local providers)
  clears the pending invitation, as do accept, decline and unavailable/wrong-email results. Entries have a 1-hour expiry;
  expired ones are rejected on read and deleted at the next start or read (no background deletion). Tests added for an
  explicit empty `READER_INVITATION_RECIPIENT_HMAC_KEY` (fails closed), `window = {}` and `window = globalThis` without
  location/addEventListener; lookalike test address is now `x@resend.dev.example.net`. Native check: Android and iOS
  `expo export` bundles contain the no-op and no `hashchange`/`popstate` listener code, and a Node harness running the
  bundle entry with an RN-like global (`window = globalThis`, no location) boots it without throwing. No device or
  simulator run. Deferred: clearing on Supabase `SIGNED_OUT` events from other paths (since done in `8946232`; see the entry above), behavioral (non-source-text)
  sign-out tests, and a real-navigation Back/Forward test script (covered for now by a local Playwright probe).
- **Recheck round 2, Beatrix items (2026-10-28):** the legacy no-HMAC resend 409 copy now depends on status (pending:
  "Cancel it and send a new invitation."; expired/declined, which have no Cancel button: "Send a new invitation."), tested
  per status. The flag-off "Readers aren't available yet." callback screen has an accessible "Return to Bookshelf" button.
  Deferred and documented only: a legacy `?token=` URL still reaches the static host (and its logs) before the client strips it.
- **Remaining:** Before real recipients, configure the server allowlist; deploy
  and verify this branch's rate limits; complete A-08 processor sign-off (the
  Resend entry is with Garnet); schedule `purge_closed_reader_invitations`;
  and obtain counsel sign-off. Provider choice
  remains pending with Jake. The purge schedule is not enabled, and 30-day
  retention is pending Garnet's A-08. TODO: "PRD copy (§9.7, §10.4, 'already
  waiting' copy) is out of scope here — TODO follow-up".

## Agent team review and merge flow — PR #72

- **Status:** Done (merged) — [PR #72](https://github.com/ali-peace/story-app/pull/72), merged 2026-10-23 at `66fafa9`.
- **Result:** Records the original same-SHA reviewer flow, with Garnet's copy review optional; the original rule requiring Freya on every code PR is superseded by the follow-up below. Also records the docs-only rule and Jake's confirmed scope (2026-10-23), Codex safety block, GitHub account note, Luna subagent model and decision entry.
- **Validation:** TOML parses; `git diff --check` is clean. CI app checks (including tests), SQL suites and prototype check passed on the PR at `f0f08ba`, `5f0f6df` and the final head `6551cc9`.
- **Remaining:** Review clearance was pending at the recorded PR #72 stage; the follow-up below updates the required reviewers by PR scope. Fresh-session automatic role discovery remains unverified.

## Reader invitations and roadmap doc reconciliation — PR #71

- **Status:** Done (merged) — [PR #71](https://github.com/ali-peace/story-app/pull/71), merged 2026-10-23 at `d7fc92c`.
- **Result:** Reader invitation persistence/lifecycle (`0014_reader_invitations.sql`,
  renamed from a timestamped name to the sequential scheme), authenticated
  reader-invitations Edge Function using Resend for invitation email, Reader
  management and acceptance UI; SQL and Edge Function tests; docs reconciliation.
  Migration 0014 also fixes the ambiguous `expires_at` reference in
  `create_reader_invitation` and requires an active Parent membership on every
  requested Bookshelf. The migration is on master; hosted migration and function
  rollout have not been verified. A resend rotates the active token only after
  delivery and finalization. A `not_sent` result, including provider 429,
  discards the staged link and leaves the old link usable. If delivery succeeds
  but finalization fails, finalization is retried once and the staged link is
  kept; both links work, and a later resend reuses the same staged link.
- **Validation (local, 2026-10-23, synthetic data only, nothing run against hosted Supabase):**
  - `scripts/test-supabase-rls-docker.sh`: migrations 0001–0014 applied; all 10
    SQL suites passed (migration-0010-idempotent, parent-setup,
    reader-invitations, recipient-parent-recording, rls including Storage,
    story-bookshelf-picker, story-deletion, story-multishelf,
    story-parent-recording, story-title-owner); all 12 public tables have RLS
    enabled and forced. `reader-invitations.sql` was auto-discovered, ran in a
    transaction with `ROLLBACK`, and passed with 28 PASS notices. Four new
    checks cover rejecting a discarded resend token while the original still
    accepts; keeping both original and staged tokens usable during a staged
    resend; preventing a reused resend stage from being discarded; and restoring
    expired status when discarding a resend of an expired invitation. It covers the
    create/accept/decline/cancel/resend (stage, finalize, discard)/remove
    lifecycle for the right actor. Only an active Parent on every requested
    Bookshelf can invite; Reader, cross-family Parent, removed Parent, anon,
    and direct RPC attempts are denied. Acceptance grants exactly the selected
    Bookshelves; wrong-email, expired, and cancelled tokens are rejected, and
    accepted-token retry is idempotent only for the same Reader. Invitation
    rows are unreadable by authenticated users and anon; client INSERT/UPDATE/
    DELETE on both tables are denied without changing rows; Parents list only
    their own Readers.
  - `reader-invitations/handler.test.ts` has 26 Deno tests using mocked
    Resend/Supabase and an injected fetcher. Global fetch is blocked and
    asserted unused; captured console output must not contain the raw token,
    email, or display name; RPCs receive only the token's SHA-256 hash. Tests
    cover send success, missing/failed auth (401), non-owner denial (403, no
    email), uncertain/rejected Resend cancellation, resend success/failure/
    rejection, network failure, HTTP 500, discard failure, reused stage,
    expired and declined originals, and finalize failure twice, finalize failure
    followed by success, and committed-on-reread; accept/decline/cancel/remove
    outcomes, disallowed origin (403), and unconfigured email (501). `deno check`
    passed on every Supabase Function TypeScript file; `deno test` passed
    (61 passed, 0 failed). CI now
    type-checks every function in the apps/app checks job.
  - `apps/app`: `pnpm install --frozen-lockfile`, `tsc --noEmit`, `pnpm lint`,
    `pnpm test:sweep`, and `node scripts/prototype-check.cjs` passed.
- **Remaining:** Reader invitations are on master, and the PR #75 hardening
  merged on 2026-10-28 at `8f4c2e7`; complete the five gates in
  [current state](current-state.md) before real recipients.

### Privacy/QA follow-ups (second commit on draft PR #71)

- Invitation recipients use a fail-closed exact-address/domain allowlist checked
  before create and on resend; blocked recipients receive 403 with no PII in
  logs. Hosted preview uses `*@resend.dev` plus named team test inboxes
  (configured privately); local accept-flow testing uses the Supabase mail
  catcher.
- The project-ref guard is configurable and fails closed when unset; `local`
  enables only the documented local Supabase URLs. The token-encryption key is
  passed through `index.ts`; staged ciphertext uses AES-GCM bound to the
  invitation id.
- Invitation tokens travel in URL fragments and stay in memory plus one-hour
  pending storage across sign-in; accept/decline sends them only in the request
  body; the callback strips the token from the address bar without adding a
  history entry. Hosted Auth email confirmation is a launch requirement; the
  hosted allowlist already has the plain web callback, and the native callback
  is needed only before native sign-in is tested against hosted.
- SQL definer RPCs return `RL429`/HTTP 429 at the 0014 defaults: Parent 10/hour
  and 30/day, recipient 3/day across Parents and create/cancel loops, Bookshelf
  10/day, invitation 5 resend stages/day with a 60-second cooldown and 3 sends
  per staged link. Resend uses the isolated sender and `Idempotency-Key` header;
  a provider 429 discards the staged link while the old link remains usable.
  Provider choice remains open with Jake.
- Management operations require active Parent membership; Reader listings show
  current account email, Parent roles are retained on accept, and invitation
  greetings do not reveal names or addresses. Expired staged links clear on
  access.
- QA coverage includes rate-limit loops, mixed shelf requests, active-Parent
  authorization/acceptance, expired-stage cleanup, and removed-Reader Story
  access. `EXPO_PUBLIC_READERS=on` enables the screens; it is off by default.
- Local validation (2026-10-23, synthetic data only, nothing against hosted):
  all 10 SQL suites passed with migrations 0001–0014 (reader-invitations: 39
  PASS notices); `deno check` passed; `deno test` 81 passed, 0 failed (46 in
  reader-invitations: handler 40, email-sender 3, index 3); `tsc`, strict lint,
  `pnpm test:sweep` (Node 22), web export, `check:dev-login`, RLS helper and
  prototype checks passed. On a local preview web export against a mock API,
  `/auth/callback#token=…` settles at `/auth/callback` with no extra history
  entry, showing the sign-in prompt when signed out and Accept/Decline when
  signed in.

## Zidane and the FFIX team — PR #70

- **Status:** Done (merged) — [PR #70](https://github.com/ali-peace/story-app/pull/70), merged 2026-10-21 (UTC) at `bb1927451807ccfb47d5c6ab8aa1d076ac8d9730`.
- **Result:** Root guidance makes Zidane the user's coordinator and authorizes delegation/internal exchanges. Adds Vivi, Eiko, Beatrix and Freya role files, a Zidane coordinator definition and a team guide. Corrects Moguo to the current standalone agent schema and clarifies inherited permissions.
- **Validation:** All seven TOML files parsed; six unique names, required role fields and matching filenames checked. All ten configuration/guidance files read back successfully from the branch. Eiko completed an independent read-only configuration review at `c20f3f3f037e815a48285bb08cb0b7e7cb0495fb`: Ready for this scope. Her optional consistency suggestion was applied: Moguo reports to Zidane.
- **Remaining:** Fresh-session automatic custom-role discovery remains unverified; PR #72 revises the review order. The available chat collaboration tools have successfully spawned Eiko with the role instructions; this does not verify automatic TOML loading. No app tests were needed for this configuration/documentation change. No scheduled service or always-running bot was installed.

## Moguo status tracker subagent — PR #69

- **Status:** Done (merged) — [PR #69](https://github.com/ali-peace/story-app/pull/69), merged 2026-10-21 at `d8b95da7797b22731d6e15cf74f462fe75777bd5`. Runtime discovery remains unverified; schema corrections landed in PR #70.
- **Result:** Adds the on-demand, read-only `moguo` custom Codex agent and [usage guide](../development/status-tracker.md). Uses the Final Fantasy IX naming convention now required for all repository subagents in AGENTS.md. Reports implementation evidence, remaining acceptance, blockers, and tracker drift; does not modify canonical plans.
- **Validation:** TOML syntax parsed successfully. A separate read-only subagent inspected plans, current PR state, and relevant source at master `9e2c86fb3dc23e447e8618e4b81b052c64e0a5c1` on 2026-10-21. No app tests or live hosted/device checks run.
- **Remaining:** Fresh-session custom-agent loading remains unverified after PR #70. Cloud clone/run was blocked by the environment proxy connection during initial setup. No schedule is installed.
- **Audit findings:** #66–#70 are merged. Invitation screens remain preview-only; hosted migrations/functions and physical-device acceptance remain unverified. The production-readiness migration checklist has been updated through 0013. This entry does not mark hosted or device gates complete.

## Entire session capture lockdown — PR #73

- **Status:** Done (merged) — [PR #73](https://github.com/ali-peace/story-app/pull/73), merged 2026-10-23 at `a4a5c51`.
- **Result:** Entire hooks in `.codex/hooks.json` are opt-in behind `ENTIRE_CAPTURE=1` and require an installed `entire`; `scripts/entire-hook.sh` also requires Node, parses project and optional local settings as JSON objects, and silently exits 0 if Node is missing, either file is invalid or not an object, a local key is outside the merge-time allowlist (`commit_linking`, `log_level`, `telemetry`, `sign_checkpoint_commits`, `absolute_git_hook_path`, `external_agents`; superseded by the follow-up below), or effective `strategy_options.push_sessions` is not exactly `false` or `redaction.pii.enabled` is not exactly `true`. The shared rule pack must be readable. PostToolUse fires only for `apply_patch`, but that does not filter the transcript: when capture is on, Entire records shell commands and their output, and redaction is the only filter. `.entire/settings.json` sets `strategy_options.push_sessions: false`, PII redaction (email, phone, address), `redaction.externalize_images: false` and `telemetry: false`. Rule pack v1.3.0 has 22 rules and 57 samples (merge-time state, superseded by the follow-up below); it covers GitHub, JWT/Supabase, `sk-`, Mux, story cleanup cron, Supabase access/personal access, GoTrue JWT, PostgreSQL password and Authorization header values (including `http.extraheader`). Its `art_` rule now requires `\bart_…`, so `start_…` and `chart_…` remain unredacted. It adds a multi-line PEM private-key rule that redacts the whole block or everything after BEGIN when END is missing, plus assignments for `MUX_WEBHOOK_SECRET`, `AUTH_JWT_SECRET`, `POSTGRES_PASSWORD`, `RESEND_API_KEY` and `EXPO_TOKEN`. AGENTS.md bans environment dumps, token and credential-file reads, and media in Codex.
- **Layers (merge-time relative `scripts/git-hooks` behavior is superseded by the follow-up below):** `pnpm install` in `apps/app` enables local hooks through its `prepare` script (skipped in CI/EAS builds, outside a Git work tree, or when `core.hooksPath` already points elsewhere); manual setup is `git config core.hooksPath scripts/git-hooks`. Worktrees share that config, but relative `scripts/git-hooks` resolves in each checkout, so a worktree or branch on an older commit without the wrappers silently runs no hooks (Freya pushed `entire/w2` that way) and only the PR and scheduled remote checks catch it; an absolute path would pin every worktree to one checkout. Pre-push checks both local and remote ref names case-insensitively for `(^|/)entire(/|$)`, rejecting refs such as `refs/entire/*`, `refs/heads/entire/*`, `refs/tags/entire/*`, `refs/notes/entire`, `Entire/x` and `feature/entire/x`, including deletions, while allowing `entire-lockdown` and `vivi/entire-lockdown`; after its checks it chains to common-dir `.git/hooks/pre-push`. The standard client-side wrappers listed in `scripts/git-hooks/README.md` chain via `_chain.sh` to common-dir `.git/hooks/<name>`, passing args and stdin through and preserving exit codes; missing, non-executable or self-referencing hooks are skipped with stdin drained. Entire and Git LFS hooks keep running, while `push-to-checkout` is deliberately not wrapped because it replaces Git's built-in `updateInstead`, and server-side hooks are not wrapped. The pull_request job applies the same case-insensitive match to the head branch and scans commits for `full.jsonl` and `transcript.jsonl` at any path, case-insensitive ULID checkpoint folders, and any `.jsonl` in hex or ULID checkpoint shards. The scheduled, manual and push-to-master job lists origin refs and fails closed with exit 2 if it cannot list them; it detects matching refs after the fact. GitHub rulesets target branches or tags. The available server-side block is a branch ruleset on `refs/heads/entire/**` (pattern `entire/**/*` or similar) with “Restrict creations” and “Restrict updates”, covering Entire's shadow branches and `entire/checkpoints/*` metadata branches. It needs a repo admin (Jake or Ali) and is not set up yet; new rulesets restrict deletions by default, so clear that restriction or have an admin bypass it for cleanup. No known server-side block covers custom refs `refs/entire/*`; those rely on `push_sessions: false`, the local pre-push hook and the scheduled remote check. The global `~/.config/entire/settings.json` layer is not checked: per Entire's docs it applies only to keys left unset by project and local settings, and the project file sets both required keys. All 7 `.codex/hooks.json` commands pin `scripts/entire-hook.sh` to its `git hash-object` value and skip on mismatch; editing the script requires updating every pin and makes Codex ask for re-review in `/hooks`, while the PR job checks the pins. The session-data guard flags `full.jsonl` and `transcript.jsonl` anywhere, matches ULID checkpoint folders case-insensitively, and flags any `*.jsonl` in a hex or ULID checkpoint shard.
- **Ref cleanup:** Jake approved deleting the 8 `refs/entire/checkpoints/*` refs on origin at 12:05 AM ET on 2026-10-23, after Freya's check; Zidane deleted all 8. Origin now has 0 `refs/entire/*` refs and 0 `entire/*` branches.
- **Future ref cleanup:** If `scripts/check-entire-remote-refs.sh` or the scheduled `Entire guard` finds refs, stop pushing and report to Cid. Get Jake's repo-owner approval; Freya checks that the refs are Entire data. Delete each approved ref with `git push --no-verify origin --delete <ref>` or use the GitHub UI for branches, then rerun `bash scripts/check-entire-remote-refs.sh` until it exits 0 and log the count in this file. Never paste ref contents.
- **Names:** Real names are never committed. Redact them with a rule pack in the gitignored `.entire/redactors/local/` (see AGENTS.md). `.entire/settings.local.json` must use only the capture hook's allowlisted top-level keys; this merge-time note is superseded below, where local `enabled: false` is documented as printing a one-line stderr notice.
- **Validation:** Settings, hooks and package JSON parse; rule-pack and workflow YAML parse; all 57 samples across 22 rules match under Go RE2 and the PEM rule covers the whole RSA sample block. `sh -n`/`bash -n` and shellcheck pass on the Entire scripts and all 23 files in `scripts/git-hooks`; `node --check` passes on the install script; `git diff --check` is clean and dist/ is untouched. The capture hook passes 30 cases including Beatrix's repros (redaction deleted, nested decoy `push_sessions: false`, unknown local keys), duplicate keys, invalid JSON, `__proto__` and missing Node; all 7 `hooks.json` commands were checked gated, ungated and pin-mismatched. Chaining passes 29 checks in a throwaway clone and worktree (existing pre-commit, LFS-style post-checkout and post-merge args, reference-transaction stdin and abort, exit codes, 300k-line stdin drain, fsmonitor-watchman, recursion with `hooksPath=.git/hooks` and symlinks). Pre-push passes 24 checks including allowed lookalikes, case variants, tags/notes, blocked deletes, `--no-verify`, chaining and worktrees. The remote check passes 18 cases including every Entire variant, lookalikes, a fake token never printed and unreachable remote exit 2. The session-data guard passes 54 cases plus Eiko's 25 and her 310-file whole-tree scan with 0 false positives. The install script leaves `core.hooksPath` unset with `CI` or `EAS_BUILD` set, outside a work tree and in a repo without `scripts/git-hooks`; it sets it once, stays quiet on a rerun and leaves a different value unchanged. Installer behavior and rule-pack coverage/count here describe the PR #73 merge and are superseded by the follow-up below.
- **Remaining:** Set up a branch ruleset on `refs/heads/entire/**` (pattern `entire/**/*` or similar) with “Restrict creations” and “Restrict updates” (repo admin Jake or Ali); clear it or have an admin bypass “Restrict deletions” for cleanup. No known server-side block covers custom refs `refs/entire/*`, which rely on `push_sessions: false`, the local pre-push hook and the scheduled remote check. Rotate the W4 `art_` bearer token (owner Ali/Jake; issuer unknown). Ask GitHub Support to purge unreachable objects and cached views from the deleted refs. Remove the Entire GitHub App's access to the repo. The scheduled ref check starts only after merge to master. Follow-up draft PR requires review under the updated flow.

## Agent-team and Entire hardening follow-up — PR #74

- **Status:** Merged — [PR #74](https://github.com/ali-peace/story-app/pull/74) (`vivi/agent-team-followup`), merged 2026-10-23 at `46f172d`.
- **Review and docs policy:** Adds the privacy catch-all and plan architecture/roadmap paths to always-PR scope; reviewers do not author docs-only commits. Beatrix and Eiko review every code PR; Freya reviews privacy-sensitive changes. It documents blocker-only same-SHA rechecks, author self-checks, checklists, CI-based QA evidence and FYI message priority.
- **Codex and capture:** `.codex/config.toml` adds the `family-story` `.env` read-deny profile and `DATABASE_URL`/`DIRECT_URL` filters; `.codex/agents/*.toml` align the team roles and review flow; `.codex/hooks.json` pins the capture hook. Documents strict JSON parsing (duplicate and Go case-variant protected keys are rejected because `Push_Sessions` could otherwise override the checked value), the allowlist `commit_linking`, `log_level`, `telemetry`, `sign_checkpoint_commits` and `absolute_git_hook_path` (no `external_agents`), and the one-line stderr notice for local `enabled: false`. The 7 hook pins use `e2f010928d08568f1ee58b5cb42ef855c989909d`. Rule pack v1.4.0 has 25 rules and 87 samples, adding prefixed secret names, EAS secret/env values, JSON-escaped values and PGP private-key blocks.
- **Hooks and refs:** Documents wrapper refresh into the absolute common-dir hook path, legacy-path repair, preservation of other `core.hooksPath` values and chaining to common-dir `.git/hooks`. The session-data guard matches `full.jsonl`, `transcript.jsonl` and shard `.jsonl` names case-insensitively. The remote check stays quiet on success; on failure it prints a fail-closed line and, for an access error, a fixed diagnostic with details redacted. It never echoes raw Git stderr; the ref cleanup process is above.
- **Validation:** All seven scratch suites under `/tmp/at2-tests` pass (capture 49, chaining 29, session-data 60, pre-push 24, remote 17, installer 17, rule pack 25 rules/87 samples under Go RE2); the CI hook-pin check passes 7/7 and the session-data check passes. Shellcheck, `sh -n`/`bash -n`, `node --check`, JSON/TOML/YAML parsing and local links/anchors pass. `git diff --check` passes for readable paths; the sandbox denies `.env.example`. `dist/` is untouched.

Update this file with every PR. Use Done after merge, In progress while work/review is active, Not started for queued work, and Blocked only when a named dependency prevents progress. The PR and roadmap tables are the project's current progress view.

## Merged pull requests

### Reconciliation at `bb19274` — 2026-10-21

Git history confirms #48, #51–#70 are merged (including #64–#68); older
draft/worktree notes below are retained as dated history, and their "draft" and
"In progress" labels do not describe current PR status. A merge means code
landed, not that hosted rollout, device validation, or the whole roadmap item
is complete. See [current state](current-state.md).

| Landed work | Remaining acceptance |
|---|---|
| #51 Library navigation, title editing, guided/segmented recording | Physical-device evidence; checksums now implemented by #61; Parent cloud setup landed in #62. |
| #53 native sample playback | Full iOS/Android camera/recovery validation, beyond the recorded Android sample result. |
| #54 synthetic Supabase Storage preview | Hosted schema/function state and synthetic RLS/upload/playback evidence need verification. PR #63 merged Mux finalization/playback. |
| #55 cloud delete/unlink/restore and cleanup | Hosted cleanup deployment/schedule and restore/tombstone operations evidence. Recently Deleted UI and local soft delete/restore are built in PR #79, per Freya’s design. |
| #59 multi-Bookshelf publish, owner controls, local note editing, 0010 lockdown | PR #61 adds Parent recording and review-time recipient selection; hosted migration/database validation remains. Notes remain manifest-backed/local only. |
| #61 Parent recording, media integrity, and iOS backup exclusion | Merged. Hosted migration 0011/database validation, native build and physical-device evidence remain. |
| #62 Parent setup and owned Bookshelf creation | Merged. Hosted migration 0012/database validation and hosted account-flow checks remain. |
| #63 synthetic Mux finalization and playback | Merged. Hosted migration history through 0013, function deployment/secrets, hosted RLS, and synthetic upload/playback evidence remain. |
| #64 plan after Mux merge | Documentation update landed; later roadmap and status changes are recorded below. |
| #65 Entire hooks portability | POSIX shell follow-up landed; tooling only. |
| #66 Reader/story selection and Garden UI | Preview-only Reader invitation and curated book-selection UI landed; invitation lifecycle, Open Library eligibility, and metadata persistence remain. Original bundled Garden artwork landed; visual device/browser evidence remains. |
| #67 documentation coverage | Documentation index and runtime/function/prototype guides landed. |
| #68 Expo validation guidance | Documentation-only command guidance landed. |
| #69 Moguo status tracker | Read-only status agent and usage guide landed; runtime discovery remains unverified. |
| #70 Zidane and FFIX team | Team guidance and specialist role configuration landed; automatic custom-role discovery remains unverified. |
| #48, #52, #56–#58, #60 product/plan decisions | Documentation merges do not satisfy implementation/device/privacy gates. |

PRs #61–#63 landed the readiness, Parent setup, and Mux preview
implementations; PR #66 added preview-only invitation screens, curated
story-selection screens, and bundled Garden artwork, without completing the
invitation or Open Library milestones. See the [recipient report](../testing/recipient-flow-2026-10-17.md),
[recording report](../testing/recording-reliability-2026-10-17.md),
[hosted report](../testing/hosted-readiness-2026-10-17.md), and
[Parent setup report](../testing/parent-setup-2026-10-17.md) preserve their
test evidence and limits. Hosted SQL and migrations 0011–0013, production
runbooks, and physical-device behavior still need verification. PR #63 passed
the app/recovery, synthetic SQL/RLS, and browser prototype CI checks; its hosted
deployment remains pending.

| Feature/item | Status (Done / In progress / Not started / Blocked) | PR link | Notes |
|---|---|---|---|
| #2 chore: enable Entire Codex checkpoints | Done | [PR #2](https://github.com/ali-peace/story-app/pull/2) | Tooling only. |
| #3 Bookshelf fixture shell (milestone 2a) | Done | [PR #3](https://github.com/ali-peace/story-app/pull/3) | Added the first Expo Bookshelf fixture shell. |
| #4 Support portrait and landscape orientation | Done | [PR #4](https://github.com/ali-peace/story-app/pull/4) | Added portrait and landscape support. |
| #5 docs: record orientation and example-name decisions | Done | [PR #5](https://github.com/ali-peace/story-app/pull/5) | Recorded orientation and invented-example rules. |
| #6 Clear lint errors and smooth web hydration | Done | [PR #6](https://github.com/ali-peace/story-app/pull/6) | Cleared lint errors and web hydration issues. |
| #7 copy: stop using 'library' to mean a single Bookshelf (P-07) | Done | [PR #7](https://github.com/ali-peace/story-app/pull/7) | Applied the P-07 distinction in copy. |
| #17 Copy and fallback nits (follow-up to #6) | Done | [PR #17](https://github.com/ali-peace/story-app/pull/17) | Completed copy and Reader fallback details. |
| #18 docs: recording-recovery real-device spike checklist | Done | [PR #18](https://github.com/ali-peace/story-app/pull/18) | Added the checklist; physical-device runs remain outstanding. |
| #19 Copy follow-ups to #7 (prototype and README) | Done | [PR #19](https://github.com/ali-peace/story-app/pull/19) | Updated prototype and README terminology. |
| #20 chore(app): add ESLint setup | Done | [PR #20](https://github.com/ali-peace/story-app/pull/20) | Added app lint configuration. |
| #21 Story Player with sample Stories (milestone 2b) | Done | [PR #21](https://github.com/ali-peace/story-app/pull/21) | Added sample Story playback. |
| #22 Land Story Player (#21) on master | Done | [PR #22](https://github.com/ali-peace/story-app/pull/22) | Integrated the Story Player. |
| #23 Story Player follow-up nits | Done | [PR #23](https://github.com/ali-peace/story-app/pull/23) | Completed Player follow-up fixes. |
| #24 ci: add checks workflow | Done | [PR #24](https://github.com/ali-peace/story-app/pull/24) | Added CI checks. |
| #25 Phone tunnel script + Expo SDK 57 patch bumps | Done | [PR #25](https://github.com/ali-peace/story-app/pull/25) | Added the phone tunnel script and SDK patch updates. |
| #26 Design language spec (docs only) | Done | [PR #26](https://github.com/ali-peace/story-app/pull/26) | Added the initial design language. |
| #27 Decision register: A-02, A-03, A-05, A-07 (Oct 14) | Done | [PR #27](https://github.com/ali-peace/story-app/pull/27) | Recorded the October 14 decision statuses. |
| #28 Design tokens + Lora/DM Sans fonts (PR A) | Done | [PR #28](https://github.com/ali-peace/story-app/pull/28) | Added shared tokens and Lora/DM Sans fonts. |
| #29 Restyle screens to the design language (PR B) | Done | [PR #29](https://github.com/ali-peace/story-app/pull/29) | Applied the first shared visual pass. |
| #30 Dev-only test-user login behind an auth seam | Done | [PR #30](https://github.com/ali-peace/story-app/pull/30) | Added local development identities behind AuthProvider. |
| #31 Decision memos: A-04 backend, A-08 region and storage | Done | [PR #31](https://github.com/ali-peace/story-app/pull/31) | Added backend and region/storage recommendation memos. |
| #32 docs: A-06 recording and upload recovery recommendation | Done | [PR #32](https://github.com/ali-peace/story-app/pull/32) | Added recovery and upload recommendations. |
| #33 App icon, splash and favicon; Reader badge border; strict lint | Done | [PR #33](https://github.com/ali-peace/story-app/pull/33) | Added branding and strict lint cleanup. |
| #34 Brand housekeeping (Eiko's #33 nits) | Done | [PR #34](https://github.com/ali-peace/story-app/pull/34) | Completed the brand follow-up. |
| docs: record A-06 draft expiry decision | Done | [PR #46](https://github.com/ali-peace/story-app/pull/46) | Merged 2026-10-15. Recorded Jake's A-06 decision: 14-day expiry, 3-day warning copy, and protections. |
| #35 On-device Story storage + drafts (B1, local-only POC) | Done | [PR #35](https://github.com/ali-peace/story-app/pull/35) | Added on-device Story storage and drafts. |
| #36 Recovery follow-ups: restore / start fresh, expiry under flags, .tmp promotion (B2a) | Done | [PR #36](https://github.com/ali-peace/story-app/pull/36) | Added restore, protected recovery, and temp-file promotion. |
| #37 On-device camera recording (B2b) | Done | [PR #37](https://github.com/ali-peace/story-app/pull/37) | Added camera capture, interruption handling, and pending-take recovery. |
| #38 Native stack headers instead of in-screen Back links | Done | [PR #38](https://github.com/ali-peace/story-app/pull/38) | Added native stack headers/back behavior, deep-link stack anchor, light-mode lock, and haptics. Full Your Library and multi-Bookshelf navigation remain future work. |
| #39 Draft review: take playback + optional note to listener | Done | [PR #39](https://github.com/ali-peace/story-app/pull/39) | Merged 2026-10-15. Draft review playback and optional listener note are in product; PRD requirement added in the plan follow-up. |
| #40 Project plan (docs/plan) + backend decisions | Done | [PR #40](https://github.com/ali-peace/story-app/pull/40) | Merged 2026-10-15. Docs-only project plan and related backend decision docs. |
| #42 UI pass — Watercolor Garden tokens, fonts, and screen restyle | Done | [PR #42](https://github.com/ali-peace/story-app/pull/42) | Merged 2026-10-15. Watercolor Garden tokens/fonts/restyle; icon/splash deferred to Roadmap 2b. |
| #43 App icon and splash (Roadmap 2b) | Done | [PR #43](https://github.com/ali-peace/story-app/pull/43) | Merged 2026-10-15. Added Jake's book-with-blossoms mark; splash/adaptive paper uses `#faf6eb`. |
| #44 Supabase + Mux free-tier milestone | Done | [PR #44](https://github.com/ali-peace/story-app/pull/44) | Merged at `939f5e7`. Added the async AuthProvider contract and development-only Supabase scaffold; local auth/repository remain default. |
| #47 Hosted gate: SecureStore, Links config, A-06 expiry notices, live RLS | Done | [PR #47](https://github.com/ali-peace/story-app/pull/47) | Merged 2026-10-15 at `a42cdae`. SecureStore sessions, link config/docs, 3-day expiry warning and day-7 reminder, direct-container RLS script. |
| #45 Hosted Supabase follow-up | Done | [PR #45](https://github.com/ali-peace/story-app/pull/45) | Merged 2026-10-15. Added synthetic RLS visibility/write-denial coverage, callback validation, draft expiry cleanup, pending-take recovery, and recording-size budget. |
| #49 chore(hosted): Family Story wiring, package IDs, EAS, App Links | Done | [PR #49](https://github.com/ali-peace/story-app/pull/49) | Merged 2026-10-15 at `8f9cc5d`. `com.alipeace.familystory` package ID, EAS profiles, SecureStore migration cleanup, hosted RLS script, App Links on story.peaces.lol. |
| #50 Reader-scoped Story lists + #49 nits | Done | [PR #50](https://github.com/ali-peace/story-app/pull/50) | Merged 2026-10-15 at `2aecc2e`. Reader ownership filtering in fixture, local, and Supabase reads; signed-out remote screens fail closed; callback fallback; grant/RLS guidance. |

## In-progress pull requests

| Feature/item | Status | PR/stack | Notes |
|---|---|---|---|
| Reconcile plan after Mux merge | Done | [PR #64](https://github.com/ali-peace/story-app/pull/64) | Merged 2026-10-19 at `ae9ffe8`. Documentation-only update from `origin/master` at `1ed8689`; hosted rollout and device/privacy gates remain tracked below. |
| Repository documentation coverage | Done | [PR #67](https://github.com/ali-peace/story-app/pull/67) | Merged Oct 20, 10:09 PM ET (Oct 21 UTC) at `9e2c86f`. Added an index and focused guides for the app runtime, Edge Function contracts, and browser prototype. Updated agent guidance to match current design and pnpm tooling. Documentation-only; `git diff --check` passed. |
| Agent team review and merge flow | Done | [PR #72](https://github.com/ali-peace/story-app/pull/72) | Merged 2026-10-23 at `66fafa9`. Parallel same-SHA review, docs-only scope and Codex safety rules; reviewer scope later narrowed by PR #74. |

## Historical in-progress PR notes (as of 2026-10-17)

The rows in this section record the status when those branches were under review.
PR #55 and PR #59 have since merged.

| Feature/item | Status | PR/stack | Notes |
|---|---|---|---|
| A-05 cloud deletion, stacked on #54 | In progress | [PR #55](https://github.com/ali-peace/story-app/pull/55) (draft, `vivi/cloud-delete`, stacked on #54) | Migration 0008 queues Reader deletes and final-link Parent removals for 30-day retention. Cleanup removes owned Storage/Mux media; Mux uses both tokens regardless of upload switch. Sweeps require the configured cron header only, and hosted RLS covers deletion/multishelf suites. Recently Deleted and durable local undo remain follow-ups. Listed local checks pass; no hosted migration, deployment, secrets, or schedule have been applied. Zidane's hosted steps are in [supabase/README.md](../../supabase/README.md#a-05-cloud-deletion-handoff-for-zidane-stacked-on-54). |
| Reader picks Bookshelves for a Story; Story title owner-only; scroll dead-space fix | In progress | [PR #59](https://github.com/ali-peace/story-app/pull/59) (draft, `vivi/shelf-picker`, based on master after #55/#58) | Before publishing, the Reader picks one or more of their active Reader Bookshelves (the starting Bookshelf is pre-checked; at least one stays checked; one-Bookshelf Readers see no picker). One Story is published with one link per picked Bookshelf in both providers, idempotent on retry. Migration 0009 adds `publish_story_upload_to_bookshelves` and replaces the link policy so a Reader can link only to Bookshelves where they are an active Reader, never for a Story pending deletion. Demo Reader now has three synthetic Bookshelves (local: Bitsy, Sample Child B, Wren; seed: Sample Child, Test Child B, Test Child C) and seed 0014 is a Parent-only non-member Bookshelf for denial tests. Story title editing is hidden for and rejected from anyone but the owning Reader (local, Supabase client, and RLS test `story-title-owner.sql`). Bookshelf, Library, Story Player and Record keep spacing and the bottom safe-area inset in `contentContainerStyle` so content scrolls edge to edge. Follow-up (same PR): links are created only by the SECURITY DEFINER publish RPCs, and clients have no INSERT on `story_bookshelves`. 0008 restore and unlink only update `removed_at`. Publish locks the reservation and the Story row, and refuses pending deletions, more than 20 targets, and new Bookshelves after the first publish. It returns only the Bookshelves actively linked, and the app uses that. Picker picks and the reserved Bookshelf are saved with the local draft; the reserved Bookshelf stays checked. Web a11y: aria-checked, a focusable locked box with aria-describedby, and an h2 heading. The owning Reader can edit the Story note on the Story page; notes stay on the device only. Migration 0010 (idempotent, applied twice in the Docker run) revokes client INSERT on `stories` (table and columns), drops 0006's Reader insert policy and the unused `stories.note` column, and re-creates both publish RPCs without `note`. Hosted dev already has 0009, so it needs only 0010. Local Docker RLS suite passes; nothing applied to the hosted project. |

## Historical draft PR note — Story title plan and PRD gap audit (garnet/story-title-plan)

| Draft PR | Status | Branch | Notes |
|---|---|---|---|
| docs: plan optional Story title + PRD gap audit | In progress | [PR #48](https://github.com/ali-peace/story-app/pull/48) (`garnet/story-title-plan`) | Docs only. Story title (Jake, 2026-10-15) incl. owner edits at any time; Roadmap 14–18; Jake decisions on invites, notifications, removed Readers; deferrals for recording limits and paid Mux; stale-status refresh. |

## Hosted wiring and Reader-scoped Stories (merged #49, #50)

#50 notes, kept for reference: Reader-scoped Bookshelf Stories and hosted-readiness follow-ups | Applies Reader ownership filtering in fixture, local, and Supabase repository reads; remote signed-out screens fail closed; adds callback fallback and explicit grant/RLS guidance; enables preview/production auto-increment while preserving local app versioning; EAS release/store builds use the committed-config hosted gate. |

## Supabase synthetic dev preview (`vivi/supabase-dev-preview`)

Status: **Merged in PR #54; Mux follow-up merged in PR #63** — the synthetic
Storage and Mux preview code is in master. Hosted deployment of migration 0013
and its functions has not been verified.

- Public URL/publishable-key configuration normalizes copied REST URLs and
  retains the legacy anon-key fallback. Development and the committed internal
  preview can select hosted Auth/Stories; production remains closed. The
  preview pins the existing exact HTTPS auth callback and uses single-page web
  output for hosted UUID routes. Library sign-in uses the magic-link seam with
  pre-provisioned accounts; roles come from active Bookshelf relationships.
- Library, Bookshelf, recorder, and Player await remote snapshots without
  fixture fallback. Migration `0006_story_media_storage.sql` adds private
  synthetic MP4 Storage, id-only paths, owning-Reader writes, member/Story-scoped
  reads, and restrictive boundaries against broad Storage policies. The client
  signs playback URLs for 300 seconds and publishes one Story/link only after
  all objects exist. Failed uploads keep the local draft; retries reuse the
  same server reservation and skip rewriting already published media.
- At PR #54, Mux remained **off**. The client interface and Edge Function stub create only
  signed-policy uploads, pass only a Story UUID to Mux, and read API/signing
  secrets only in the server runtime. Missing credentials/server enablement
  returns 501. No Data SDK, webhook finalization, or playback-token issuer is
  added. The Storage preview does not require Mux credentials.
- The shared SQL suite and hosted helper cover member/non-member/anon reads,
  owner/non-owner writes, removal, pending-media privacy, and publication
  retries. **Live 0006 RLS remains outstanding:** Docker's daemon/socket is
  unavailable; a local PostgreSQL socket attempt is also sandbox-denied.
  Earlier hosted RLS evidence applies only to migrations through 0005.
- [Hosted steps for Zidane](../../supabase/README.md#hosted-steps-for-zidane)
  include explicit project selection, timestamp-history repair for 0004/0005
  before `db push`, function deployment, secret names only, hosted RLS, and the
  synthetic recording/playback smoke check. Device auth/persistence, iCloud,
  web session review, Freya/counsel/A-08, and production gates remain open work.
- The external assumptions-log append was attempted directly but the file is
  mounted read-only in this environment. The prepared append is saved at
  `/tmp/vivi-supabase-preview-assumptions.md` for the operator.
- Validation (2026-10-16): app TypeScript, strict lint, `test:sweep` (13,460
  native/web storage crash points), dev-login stripping exports, prototype
  checks, and production-gate denial all passed. The Mux handler typecheck and
  mocked hosted-helper success/denial paths passed without network calls.
- Git staging in this worktree is blocked because its shared Git metadata at
  `/workspace/story-app/.git` is mounted read-only. The handoff includes logical
  commits in a writable temporary Git checkout and
  `/tmp/vivi-supabase-dev-preview.bundle`; the original worktree keeps all
  changes uncommitted until its Git mount becomes writable. Nothing is pushed.

### Draft PR #54 notes (2026-10-16)

- Stacked on #53 (merged `origin/vivi/native-sample-playback` at 68c8a8e); #51 merged to master at 48f7e96.
- Docker RLS suite ran and passed at af6d3c8 (prior run). The new 0006 Storage policies have **not** had a live RLS run yet (Docker daemon unavailable in this sandbox).
- iOS native `localUri` playback is not yet confirmed on a device.
- Known, pre-existing, not fixed here: on web, browser Forward after Back reloads the page and loses the in-memory sign-in, so the Story shows "couldn't find".
- #53 follow-ups (7faa906): Try Again re-runs sample resolution (`usePlayableSources` retry) with a resolve timeout and a Loading status overlay; `safePlaybackErrorMessage` redacts bare absolute paths (tested); Android hardware back and stack pops route through `resolvePlayerBack`; the back label reads "Your Library" when the destination is `/`; draft-review title input normalizes tabs/control whitespace; `test:sweep` list cleaned up.
- Beatrix web cross-tab (c53d3a5): `persist` re-reads the stored manifest, rebases this tab's edits onto the fresh record, and releases only media paths also present in the freshly read record; second-tab regression in the crash harness.
- Freya expiry (7c15124): an abandoned re-record of a finished Story expires 14 days after the replacement started — only the new clips are released (tombstone-first), the Story reverts to `previousMedia`, and the Story plus earlier take are kept. A re-recorded never-finished draft uses normal 14-day expiry from `createdAt`, releasing both takes. The 10-minute guard stays; nothing expires while a take is pending; recovered unknown-Reader drafts are exempt. Rows added to the take-lifecycle matrix.
- Freya gaps (e5d781f): matrix row for discard/delete during needs-check (blocked; queued releases finish after Repair); finished Stories that lost a segment keep a persisted `recoveryIncomplete` marker shown on the Story card and Player after Repair; an intact current take with a broken `previousMedia` now raises needs-check instead of returning early.
- **A-05 production gate before any real family data:** cloud deletion and reservation-expiry cleanup are implemented locally by the in-progress A-05 work, but migration 0008 still needs hosted application after 0007, function deployment, scheduling, and verification. Legal/A-08 review and backup/restore tombstone handling remain required. Synthetic data only.
- Story notes are local-only in hosted preview: `stories.note` is always written as null; notes stay on the device (tested).
- Hosted preview uploads only the bundled sample module; camera takes stay local (tested). Segments bounded to 1–20; reservations expire after 24h; one Mux upload per reservation.
- Should-fixes: Storage asserts RLS is enabled and rejects a 21st segment path; Mux checks reservation expiry/publication; preview copy explains the bundled-sample-only flow.
- Untraced (Eiko): web hydration warning and a 404 after reload on hosted preview; not yet root-caused.
- Hosted run (Zidane, at b4777c2): surfaced three issues, fixed in one follow-up head: (1) Mux test mode was ignored because `test: true` sat in `new_asset_settings`; it is now top-level next to `timeout` (tested). (2) `storage-rls.sql` upserts failed on hosted with 42P10 (hosted `storage.objects` only has a partial unique index `(bucket_id, name COLLATE "C") WHERE archived_at IS NULL`); the test now picks the ON CONFLICT target at runtime, passing on local Docker and the hosted shape. (3) Retrying `mux-upload` after the asset exists returned 502 (Mux returns no upload URL); it now returns 200 `{ uploadId, assetId }` with no URL, and the client treats that as already uploaded (tested). A-05 and remaining should-fixes stay for the next PR.

## Historical draft PR note — Bookshelf navigation, Story titles, and guided recording (`vivi/bookshelf-nav`)

Status at the time: **In progress**. [PR #51](https://github.com/ali-peace/story-app/pull/51) merged 2026-10-16.

| Draft PR | Status | Branch | Notes |
|---|---|---|---|
| Bookshelf-scoped Library and Story recording improvements | In progress | [PR #51](https://github.com/ali-peace/story-app/pull/51) (draft, `vivi/bookshelf-nav`) | Adds local multi-Bookshelf Library navigation, originating-Bookshelf Player routes, optional owner-edited Story titles, a recording Bookshelf picker, and the PRD §§9.12–9.13 recording flow. Freya review fixes preserve the last good take during re-record cancellation, clean incomplete segment drafts safely, group recovered segments, and keep recovery flags off existing drafts. Eiko follow-ups restore the web sample-clip action, sanitize and fail closed on Supabase title edits with an additive Reader-only RLS migration, give header Back buttons 44pt targets, and remove the dev login heading. Freya's title privacy rule now strips titles from native and web manifest recovery backups; restore keeps titles absent and display surfaces use the Book title or prompt, then “Untitled Story.” Synthetic fixture data only; `npx tsc --noEmit`, `pnpm lint`, `pnpm test:sweep` (13,460 storage crash kill points), `pnpm check:dev-login`, and `node scripts/prototype-check.cjs` passed. Freya retention fix (Zidane take-lifecycle rule A/B): failed or abandoned re-records keep the earlier take referenced and playable; deliberate discard/delete and successful newer-take saves release superseded clips via tombstone-first journal replay, without permanent `previousMedia` protection. Beatrix's missing-segment switch-back guarantee remains; finished partial Stories keep survivors and enter needs-check, and mixed recovery tombstones switched-out clips. A 25-case lifecycle matrix and crash checks cover retention, complete release, and a finished segmented Story missing one segment (survivors kept, needs-check, no survivor tombstones). Beatrix follow-ups route backup restores for finished Stories and drafts through the same segment checks, with unit/crash coverage, and add tested neutral copy for unreadable free-space/size metadata. RLS tests cover removed owning Reader and anon title-update denials, plus NOT VALID legacy titles: readable over 60 characters, rejected when an update stays over 60, accepted when shortened to 60 or fewer. This pass could not rerun Docker RLS because Docker/server sockets are blocked in the environment. Migrations 0004/0005 RLS: Docker suite (`supabase/tests/rls.sql`) passed (Beatrix/Freya); applied to hosted Family Story by Zidane and the hosted RLS check passed at `ef3a007`. Physical-device validation remains outstanding. |

Freya retention fix (2026-10-16, Zidane's third take-lifecycle review): one rule is documented beside `persistManifest` and enforced across recording, recovery, and deletion. **(A)** The earlier take survives every failed or abandoned re-record: crash, missing new clip, leave, cancel, countdown exit, and permission/background loss. Its files stay playable and referenced by the live record's `media` or `previousMedia`; they are never added to permanent clip protection. Automatic expiry/deduplication keeps records that still own an earlier take. **(B)** Deliberate Story/draft discard or deletion releases every clip, earlier takes included; successfully saving a newer take releases all superseded clips. Every release uses a durable removal intent and tombstone-first deletion, including switches that keep the same Story id. Finished segmented Stories with missing segments retain their survivors and enter needs-check; mixed recovery passes tombstone switched-out clips before setting that block, and journal replay finishes deletion after Repair/restart. The [take lifecycle matrix](../../apps/app/scripts/test-take-lifecycle.mjs) runs 25 cases in `test:sweep`, including single-file and segmented earlier takes plus a finished segmented Story with one missing segment (no `previousMedia`; survivors kept and never tombstoned; needs-check survives restart): each A case checks bytes, playback, and ownership; each B case ends with Story removal and zero clips/orphans after sweep and restart. Successful-save cases first verify that only the playable newer take remains. The crash harness checks A at every re-record kill point and B after removal completes on restart, including tombstones before clip deletion and no protected clip leaks.

Beatrix review follow-up (2026-10-16): the native segment loop uses the take's locally computed storage limit, subtracts actual saved file bytes from its total budget, and checks free space again before every segment. If storage drops below the 200 MB reserve or cannot be checked, capture stops and saved segments remain available. Mocked-camera tests cover the options passed to `recordAsync`, segment pause/resume, camera switches, background/permission loss while paused or saving, leave/discard during capture/pause/save, replacement takes, and process restart between saves. The storage crash harness now covers segment appends and `replaceExistingMedia` after both single-file and segmented takes; both suites run in `test:sweep`.

Garnet's Story title decision (2026-10-16): **60 characters after trim**. The shared sanitizer, Supabase reads/writes, draft review, and Story title editor enforce the cap; both title inputs show a live character counter. Migration `0004_reader_story_title_update.sql` adds `char_length(title) <= 60` as `NOT VALID` so legacy rows do not block the migration while new/updated rows are checked. Cloud Book Readings keep their catalog fallback in `book_title` (migration `0005_story_book_title.sql`). An absent/cleared title displays the Book title or prompt, then **Untitled Story**. Story titles and notes remain stripped from native and web manifest recovery backups. Migrations 0004/0005: the Docker RLS suite passed (Beatrix/Freya), and Zidane applied both to hosted Family Story; the hosted RLS check (`authenticated_story_update=title-only`, including `book_title` not updatable) passed at `ef3a007`.

**Hosted migration history note:** hosted Family Story records 0004/0005 under timestamp versions (applied outside `supabase db push`), so the next `supabase db push` needs `supabase migration repair` to reconcile versions first. `scripts/test-supabase-rls-hosted.sh` requires `SUPABASE_PROJECT_REF` to be set.

**Downgrade risk:** this build writes manifest v3. Older app builds that only understand v1/v2 show v3 as **needs-check** (unreadable/newer version); compatibility when upgrading does not imply safe downgrade behavior.

**Device QA outstanding:** verify on physical phones that leaving a normal (non-re-record) recording after segments have already been saved discards that footage by design, after the Leave Recording and Discard confirmations. For a re-record, verify that those confirmations discard only the replacement attempt and restore the last saved take. Native pause/fallback, camera switches, storage pressure, background/permission loss, and force-quit recovery still need device evidence.

The app package is `com.alipeace.familystory` only. An earlier PR briefly tried
a different identifier; it was reverted and Jake locked
`com.alipeace.familystory`. The EAS-managed Android upload keystore for
`com.alipeace.familystory` has key alias
`588a91817b42d48b349d715de406750a`, SHA-256
`69:7E:A9:B1:56:97:43:FF:25:84:12:22:08:B0:86:F7:4B:AD:C1:30:F6:AC:06:C3:00:3D:31:0D:F6:76:17:71`;
assetlinks uses that package and fingerprint. The earlier keystore
(from the reverted attempt, alias `6fa10726f1329cf1b0be653aa5480ff1`) is
unused. No keystore files are committed.

EAS has development, preview, and production build profiles under `@jrp07f/app`
with projectId `e0d76813-e3be-4a26-a03d-9915e2bb51dd`. There is no submit
profile (removed; store submission is not intended).

Do not make production or store builds (`eas build --profile production` / `eas submit`) until the hosted-project gate checklist is fully MET.

### Hosted configuration recorded

- Android App Links assetlinks are live on story.peaces.lol, deployed from
  `web/links/` in this repo to the Cloudflare Pages project `family-story-links`.
- The Android assetlinks fingerprint comes from the EAS-managed upload
  keystore for `com.alipeace.familystory` (alias
  `588a91817b42d48b349d715de406750a`, SHA-256 `69:7E:...:17:71`). If Play App Signing
  is used, add the Play app signing key SHA-256 to assetlinks later. No
  keystore files are committed.
- The AASA source is absent from `web/links/`, and the Pages deployment has no
  AASA file. iOS Universal Links device verification remains NOT MET until a
  real Apple Team ID exists. The stale edge response is documented below.
- Hosted Family Story auth redirects are configured with these values; no keys or
  tokens are included here:

  site_url=https://story.peaces.lol

  uri_allow_list:
  - https://story.peaces.lol/auth/callback

- No wildcard, localhost, `exp://`, or custom-scheme redirects are on hosted
  Family Story (verified via GET config/auth on 2026-10-15 ~22:00 ET). Development
  redirects (`com.alipeace.familystory://auth/callback`,
  `com.alipeace.familystory:///auth/callback`,
  `exp://127.0.0.1:8081/--/auth/callback`, and
  `http://localhost:8081/auth/callback`) belong in local
  `supabase/config.toml` or a future separate Supabase dev project only.
- `EXPO_PUBLIC_AUTH_LINK_HOST=story.peaces.lol` is set as a plaintext EAS
  project environment value for preview and production; it is not in git.
- Added `supabase/migrations/0002_default_privileges.sql` to revoke anon's
  default table, sequence, and function privileges and public's default
  function privilege for postgres-created public objects; applied to hosted on
  2026-10-15 ~22:00 ET.
- Added `supabase/migrations/0003_authenticated_default_privileges.sql` to
  revoke authenticated default privileges for postgres-created public objects
  while keeping 0001's explicit per-table SELECT grants; applied to hosted on
  2026-10-15 ~22:10 ET. `recordings` remains ungranted.

### Hosted-project gate checklist (Freya)

| Requirement | Status | Remaining work |
|---|---|---|
| SecureStore | **Implementation MET; device verification NOT MET** | Native chunked SecureStore is wired; adapter coverage exists. Check session persistence in a development build on a physical device. |
| Universal Links / App Links | **Android association deploy MET; iOS NOT MET** | story.peaces.lol serves Android assetlinks from `web/links/`. The source and Pages deployment have no AASA file; iOS verification remains NOT MET until a real Apple Team ID exists. |
| AsyncStorage session migration (Freya finding 1) | **Implementation MET** | Migration rereads SecureStore before deleting AsyncStorage and keeps the old value if confirmation fails. Physical-device check remains. |
| Release redirect allowlist (Freya finding 5) | **Implementation MET** | Hosted Family Story allows only `https://story.peaces.lol/auth/callback`; custom-scheme redirects are development-only and are not on the hosted project. |
| Live RLS verification (local container) | **MET** | PR #47's Docker direct-container run confirmed all five public tables have relrowsecurity=t and relforcerowsecurity=t. |
| Live RLS verification (hosted) | **MET** | Applied `0001_init.sql` via the Supabase Management API. All five public tables reported relrowsecurity=t and relforcerowsecurity=t on 2026-10-15 at about 21:31 ET. `rls-helpers ok is_current_user_bookshelf_member=definer,search_path='' can_current_user_access_story=definer,search_path=''` (2026-10-15 ~22:00 ET); both are SECURITY DEFINER in schema `private`. Added `0002_default_privileges.sql` for future postgres-created public objects and applied it to hosted on 2026-10-15 ~22:00 ET. Added `0003_authenticated_default_privileges.sql` to revoke authenticated default privileges while retaining 0001's explicit SELECT grants, and applied it to hosted on 2026-10-15 ~22:10 ET. `rls-grants ok anon_role_table_grants=none anon_table_privileges=none client_tables_have_policies=true` (recordings is deny-all with no policies by design). |
| EXPO_PUBLIC_AUTH_LINK_HOST in EAS env | **MET** | Set to `story.peaces.lol` for preview and production EAS environments; `.env.example` only shows a placeholder. |
| Web session storage | **NOT MET** | Review web session storage (localStorage exposure, XSS posture) before any hosted web build. |
| Physical-device verification | **NOT MET** | Run the native auth, link, and persistence checks on physical iOS and Android devices. |
| Apple Team ID / iOS Universal Links | **NOT MET; DEFERRED** | A real Apple Team ID and an AASA source/deployment are required before iOS Universal Links can be verified. This does not block this PR. |
| iCloud backup verification | **NOT MET** | Verify recording backup behavior, complete the Roadmap 5 native configuration/device work, and state it in the privacy copy before real media. |
| Async screen wiring | **Implementation MET for synthetic dev preview; live verification NOT MET** | `useAppStories` awaits RLS-backed remote reads; the internal preview selects remote providers. Migration 0006 deployment, live Storage RLS, and recording/playback smoke evidence remain outstanding. Production remains closed. |
| Mux finalization/playback | **Implementation MET; hosted verification NOT MET** | [PR #63](https://github.com/ali-peace/story-app/pull/63) (merged) adds signed webhook finalization, upload status polling, playback tokens, and web HLS. The default-off preview handles one bundled sample MP4 only. Hosted migration history through 0013, five Edge Function deployments/secrets, hosted RLS, and synthetic upload/playback evidence remain. |

PR #47's 3-day expiry notice and day-7 reminder appear while the Bookshelf
screen is open; there is no push notification. The hosted RLS result is met,
while the overall hosted-project readiness remains in progress because device
verification and other integration work are still outstanding. Apple account
work is deferred and is not a prerequisite for this PR.

## Roadmap work

| Feature/item | Status (Done / In progress / Not started / Blocked) | PR link | Notes |
|---|---|---|---|
| Roadmap 1: Your Library → Bookshelf → Story navigation | In progress | [PR #38](https://github.com/ali-peace/story-app/pull/38), [PR #51](https://github.com/ali-peace/story-app/pull/51), and [PR #62](https://github.com/ali-peace/story-app/pull/62) (merged) | Library, Bookshelf routes, Story routes, and Parent setup are implemented. Hosted migration/account-flow verification remains. |
| Roadmap 2: UI pass — Watercolor Garden tokens, fonts, and screen restyle | Done | [PR #42](https://github.com/ali-peace/story-app/pull/42) (merged) | Watercolor Garden tokens, Cormorant/Lora fonts, and screen restyle landed. Icon/splash moved to Roadmap 2b. |
| Roadmap 2b: App icon and splash (Jake option 1) | Done | [PR #43](https://github.com/ali-peace/story-app/pull/43) (merged) | Added Jake's book-with-blossoms mark; splash/adaptive paper uses `#faf6eb`. |
| Roadmap 3: Draft status and review playback | Done | [PR #39](https://github.com/ali-peace/story-app/pull/39) (merged) | Local draft review playback and optional listener note shipped; PRD requirement recorded. |
| Roadmap 4: Hosted Supabase readiness | In progress | [PR #47](https://github.com/ali-peace/story-app/pull/47), [PR #49](https://github.com/ali-peace/story-app/pull/49), [PR #50](https://github.com/ali-peace/story-app/pull/50), [PR #54](https://github.com/ali-peace/story-app/pull/54), [PR #61](https://github.com/ali-peace/story-app/pull/61), [PR #62](https://github.com/ali-peace/story-app/pull/62), [PR #63](https://github.com/ali-peace/story-app/pull/63), and [draft PR #71](https://github.com/ali-peace/story-app/pull/71) (open, unmerged) | Synthetic Auth/Storage preview, Parent setup, and Mux finalization code are implemented. Draft PR #71 adds migration 0014 and the Reader invitation function. Local providers remain defaults. Hosted history through 0013 and migration 0014, RLS, function deployment/secrets, cleanup scheduling, and Mux upload/webhook/playback smoke checks remain unverified. Production stays closed; use synthetic data only. |
| Roadmap 5: Exclude saved iOS recordings from iCloud backup | In progress | [PR #61](https://github.com/ali-peace/story-app/pull/61) (merged) | Native backup-exclusion code is implemented; compile the development build and verify behavior on a physical iPhone before real family media. |
| Roadmap 6: Segment recording and checksums | In progress | [PR #51](https://github.com/ali-peace/story-app/pull/51) and [PR #61](https://github.com/ali-peace/story-app/pull/61) (merged) | Durable segments and local SHA-256 checks are implemented. Physical-device evidence remains; preserve every unaccounted recording. |
| Roadmap 7: Day-7 reminder and on-device encryption | In progress | [PR #47](https://github.com/ali-peace/story-app/pull/47) (merged) | PR #47 implemented the 3-day warning and day-7 reminder. Define the encryption key lifecycle and test restore/key-loss behavior before enabling encryption; do not encrypt the only copy. |
| Roadmap 8: Recording and playback validation | Not started | — (no PR yet) | Complete the recovery checklist on physical phones and record browser/accessibility evidence against the A-07 baseline (iOS 17+, Android 10+, current Chrome/Safari/Firefox; scaling and screen-reader labels; no captions in v1). |
| Roadmap 9: Parent setup and Your Library | In progress | [PR #62](https://github.com/ali-peace/story-app/pull/62) (merged) | Profile setup, atomic Child/Bookshelf creation, multi-Bookshelf Library data, and link-only reuse of existing Stories are implemented. Hosted migration 0012 and account-flow verification remain. See the [Parent setup report](../testing/parent-setup-2026-10-17.md). |
| Roadmap 10: Reader invitations and management | Merged; real recipients gated | [PR #71](https://github.com/ali-peace/story-app/pull/71) (merged 2026-10-23 at `d7fc92c`; hardening in PR #75, merged 2026-10-28 at `8f4c2e7`); [PR #66](https://github.com/ali-peace/story-app/pull/66) added the preview UI | PR #71 implements persistent per-Bookshelf invitations, seven-day expiry, email delivery through Resend, confirmed-email acceptance/decline, cancel/resend, Reader removal/re-invitation, story counts and filtered Story viewing, Select All, and unavailable/error states. SQL and Edge Function tests added in #71. Hosted configuration, email delivery, and end-to-end acceptance remain open. |
| Roadmap 11: Book and prompt selection | In progress | [PR #66](https://github.com/ali-peace/story-app/pull/66) | Added story-type, curated in-app book search, manual public-domain confirmation, and optional personal prompt selection before recording. The Open Library US catalog and saving/publishing the selected metadata remain deferred; current choices are session-only. |
| Roadmap 12: Story sharing, deletion, and notifications | In progress | [PR #55](https://github.com/ali-peace/story-app/pull/55) (A-05 cloud deletion, stacked on #54) | Preserve one Story across Bookshelves. PR #55 implements the cloud part of Jake's 2026-10-16 policy: cloud tombstones, owning-Reader soft delete with 30-day restore and purge, Parent remove-from-this-Bookshelf with Undo, last-link purge, and expiry processing. The P-05 confirm-then-Recently-Deleted Undo UI and the in-app-only Parent notification (decided by Jake, 2026-10-15) remain future work. |
| Roadmap 13: Production operations and real-data readiness | Not started | — | P-06: Jake and Ali own operations; EAS builds/releases; Supabase built-in backups; family email inbox for privacy requests. Runbooks and restore rehearsal still required before real family media. |
| Roadmap 14: Optional Story title | Done | [PR #51](https://github.com/ali-peace/story-app/pull/51) (merged) | Optional title, owner-only edits, 60-character cap, and recovery-backup stripping are implemented. |
| Roadmap 14a: Listener note editing after publish (P-10) | Done | [PR #59](https://github.com/ali-peace/story-app/pull/59) (merged) | Owning Reader edits the note on the Story page; Parents are read-only and note text stays local. |
| Roadmap 15: Guided recording flow (PRD §§9.12–9.13) | In progress | [PR #51](https://github.com/ali-peace/story-app/pull/51) (merged) | Guided, segmented recording is implemented. Physical-device validation remains. |
| Roadmap 16: Recording Bookshelf picker | Done | [PR #51](https://github.com/ali-peace/story-app/pull/51), [PR #59](https://github.com/ali-peace/story-app/pull/59), and [PR #61](https://github.com/ali-peace/story-app/pull/61) (merged) | Reader and Parent flows select and persist recipient Bookshelves. |
| docs: record P-09 recipient Bookshelf picker decision | Done | [PR #60](https://github.com/ali-peace/story-app/pull/60) (merged) | Records the multi-select picker behavior. |
| Roadmap 17: Reader-scoped Story visibility | Done | [PR #50](https://github.com/ali-peace/story-app/pull/50) and [PR #51](https://github.com/ali-peace/story-app/pull/51) (merged) | Reader filtering and Player next-Story scoping are implemented. |
| Roadmap 18: Watercolor Garden illustrations | In progress | [PR #66](https://github.com/ali-peace/story-app/pull/66) (merged) | Implementation merged in PR #66; visual acceptance on supported phone/browser sizes remains unverified. |
| Physical-device recording-recovery checklist | Not started | [PR #18](https://github.com/ali-peace/story-app/pull/18) | PR #18 added the checklist; no complete device results are recorded yet. |

## Blocked gates and remaining nits

| Feature/item | Status (Done / In progress / Not started / Blocked) | PR link | Notes |
|---|---|---|---|
| Use real family media on iOS | Blocked | — | Wait for Roadmap 5's physical-iPhone evidence and development-build configuration. |
| Use real family media in Supabase/Mux | Blocked | — | Requires Freya's privacy sign-off, counsel review of the Jake-approved US-only A-08 defaults, signed processor terms, written region/deletion/backup windows, and a restore plan that reapplies tombstones. |
| A-05 production deletion and retention | Blocked | — | Legal review with A-08 remains required. P-05 confirm-then-Recently-Deleted Undo is decided. |
| A-07 supported OS/browser/accessibility promise | Not started | — | Baseline decided (iOS 17+, Android 10+, current Chrome/Safari/Firefox; system text scaling and screen-reader labels; no captions in v1). Evidence still needed on Roadmap 8. |
| P-01 invitation flow | Merged; real recipients gated | [PR #71](https://github.com/ali-peace/story-app/pull/71) (merged 2026-10-23 at `d7fc92c`; hardening in PR #75, merged 2026-10-28 at `8f4c2e7`); [PR #66](https://github.com/ali-peace/story-app/pull/66) (preview UI) | Email and seven-day expiry decided (Jake, 2026-10-15). PR #71 covers persistence, delivery integration, explicit acceptance/decline, cancellation/resend, removal and re-invitation. Validation is recorded in the PR #71 section above. Hosted setup, provider delivery, and end-to-end acceptance remain unverified. Resend/cancel token behavior and invited-account matching are Assumption (logged). |
| P-02 public-domain book search | In progress | [PR #66](https://github.com/ali-peace/story-app/pull/66) (merged UI preview) | Curated fixture search and manual self-attestation exist; Open Library US eligibility and persisted/published metadata remain. |
| P-03 Parent notification delivery | Not started | — | In-app-only delivery decided (Jake, 2026-10-15); Story tap-through is Assumption (logged); no push/email channel is in the initial scope. |
| P-05 global Story deletion controls | Merged; follow-ups open | [PR #55](https://github.com/ali-peace/story-app/pull/55) (merged 2026-10-17 at `1aeb2ad`) | Hosted Story deletion has a named confirm and an immediate 30-day Restore action; Parent removal is Bookshelf-scoped. The Recently Deleted section in Your Library and local soft delete/restore are built in PR #79, per Freya’s design; hosted deployment and restore evidence remain. |
| P-06 production operations | Not started | — | Jake and Ali own operations; EAS; Supabase built-in backups; family email inbox for privacy requests (decided). Runbooks still required. |
| Supabase Free backup/restore fit | Blocked | — | P-06 selects Supabase built-in backups; confirm Free-plan restore/tombstone behavior meets A-05/A-08 before real family data. |

## Tracking workflow and documentation homes

GitHub Issues and one GitHub Projects board named Family Story MVP remain the recommended work queue for execution details. Suggested board columns are Backlog, Ready, In progress, and Done; use a small label set such as feature, bug, architecture, spike, and docs. Each issue should state why it exists, expected behavior, acceptance criteria, and related decision/PR links. Avoid an issue for every tiny change. This in-repo table tracks PR-level history, roadmap status, and blockers; update it with every PR.

The durable information stays with its subject:

| Information | Home | What belongs there |
|---|---|---|
| Product scope, user journeys, and copy | docs/design/product-requirements.md | Product behavior, roles, MVP boundaries, privacy expectations, and unresolved product questions |
| Architecture and decision status | docs/architecture/ and docs/decisions/ | Platform, provider boundaries, decisions, rationale, and prerequisites |
| Current app and development commands | docs/plan/README.md and apps/app/README.md | Project orientation, how to run the app, and checks |
| PR/roadmap status | docs/plan/progress.md | Merged PRs, work status, blockers, and remaining nits |
| Operational runbooks | docs/plan/roadmap.md item 13 before real family data | Deployment, release, backup/restore with tombstone replay, privacy requests, monitoring, and incident procedures |

The former guide recommended an issue set for Expo setup, a fixture Bookshelf/Player, a camera/recovery spike, and a decision review before production upload. Expo/Bookshelf/Player work is complete in the merged PRs; the real-device recovery run remains outstanding; the persistent Story slice is now the Supabase + Mux milestone, with A-08 and privacy gates.

Linear remains an option if recurring grooming, cycles, and cross-project planning become useful. If adopted, select it as the task source of truth and link its work to GitHub rather than maintaining two detailed task queues.

Entire is optional, opt-in session provenance, not a task tracker. Session push is off (`strategy_options.push_sessions: false`), so checkpoint refs stay in the local clone; origin must never have `refs/entire/*` refs or `entire/*` branches, and the `Entire guard` workflow checks for them. Secret redaction is best-effort. Never include child names, family recordings, production data, or credentials in session records.

If using the configured Entire integration, settings are in `.entire/settings.json` and hooks are in `.codex/hooks.json`; capture runs only with `ENTIRE_CAPTURE=1`, and newly started sessions are needed to load newly approved hooks. Confirm hook trust with `entire status --detailed` before relying on provenance; checkpoints are not synced to origin. This table remains the PR-level view; once the GitHub issue queue is active, keep detailed tasks there rather than duplicating a second backlog here.

## Source guide folded from the former tracking document

- Keep the PRD, decision register, architecture memos, plan index, and operational runbooks in their subject-specific documents.
- Link meaningful work to the Markdown document it changes and update the decision register when a durable decision changes.
- Reserve release milestones for an actual target version/date. Use project milestones or issue groups for near-term work.
- The browser prototype remains a UX reference; product implementation is in apps/app. Preserve dist/ and run its existing check from the correct repository-relative path.

### Production build gate (tooling)

This hosted-readiness gate is **EAS-only**. It allows development and preview
profiles, and blocks other EAS profiles and store distributions until the gate
is met. Both `apps/app/app.config.ts` (when `eas-cli` sets `EAS_BUILD_PROFILE`)
and the EAS `eas-build-pre-install` hook run `scripts/production-build-gate.cjs`.
The gate reads the production profile's `FAMILY_STORY_HOSTED_GATE` from
committed `apps/app/eas.json`; a dashboard environment value cannot open it.
Production currently pins the value to `closed`, so opening the gate requires a
reviewed config change. The hosted gate does not block local `expo run`, local
`expo prebuild`, or Xcode / Android Studio archives. The local-provider guard
also runs for production bundles (`NODE_ENV=production`: `expo export`,
`eas update`, and production prebuild) unless the EAS profile is `development`
or `preview`, so a debug-login export cannot ship over the air. Unset providers
stay the Supabase default.

### Signed-out Story visibility

Bookshelf and Story screens stay fail-closed until identity **and** role are
known: signed-out means no viewer for every provider, so Bookshelf is empty and
Stories are not found. The demo Parent becomes a viewer only after explicit
DevLogin. Preview and release local builds strip DevLogin and therefore show an
empty Bookshelf until A-03; this is expected. Signed-in sessions without a
recognized role and loading states also stay viewerless. Client filtering uses
an explicit parent/reader allowlist so unknown roles cannot broaden visibility.
The static `web/links/auth/callback` page is an install/open fallback only and
does not close A-02 or A-03.

### story.peaces.lol AASA (for Zidane/Freya)

The AASA source in `web/links/` is absent, and the current Pages deployment has
no AASA file. A stale edge/zone response may still serve an old Team ID
placeholder body at the plain
`/.well-known/apple-app-site-association` URL until Jake purges the peaces.lol
zone or the cache expires. The `web/links/_headers` rule sets
`Cache-Control: no-store, max-age=0` for that path. Do not redeploy Cloudflare
for this stale response; Android is unaffected and iOS waits on a real Team ID.

### Native sample playback in Expo Go (vivi/native-sample-playback)

Android Expo Go via the https tunnel showed "We couldn't play this story right
now" for bundled sample Stories while web played. expo-video 57 turns a
`require()` asset number into the remote Metro URL
(`/assets/?unstable_path=…/x.mp4?platform=android&hash=…`, no file extension in
the path); the clip serves over the tunnel (200/206, `video/mp4`), so the
suspected cause is ExoPlayer failing on that dev-server URL rather than
cleartext (the tunnel bundle URL is https). Players now resolve bundled
numbers with `Asset.fromModule(...).downloadAsync()` on native and play the
local file URI; web is unchanged. A `__DEV__`-only log
`[story-player] playback error story=<id> message=<redacted message>` (ids
only, URIs stripped) confirms on device if anything still fails.

- Roadmap 12 follow-up: local `deleteStory` is Reader-only (per Jake, 2026-10-16,
  only the owning Reader deletes; a Parent only removes from their own Bookshelf).
  Durable local undo remains a follow-up because local deletion removes its media immediately.
- Record opened from Your Library now labels its back button "Your Library".
- Web export now includes `+not-found.html` (new `+not-found` route).
- Jake confirmed on his Android phone (Expo Go, tunnel) that sample Stories now play with this fix.
- Readers B1: row primary actions use `readers-row-<status>-action-<rowId>` testIDs, asserted on rendered pressables in `scripts/test-readers-ui.mjs`.
- Player screen: removed the redundant in-page "Back to Bookshelf" link. The header back button (44pt minimum target, accessibilityLabel "Back to Bookshelf") goes back only when the previous route is the origin Bookshelf; otherwise (cold deep link, where the `index` anchor puts the Library underneath) it replaces to the origin Bookshelf from `bookshelfId` (first value if an array) or the repository lookup, else `/`. Tested in `scripts/test-player-back.mjs`.
