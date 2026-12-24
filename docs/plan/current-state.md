# Current state

**Snapshot:** 2026-12-21, `origin/master` (with hosted Supabase
`rpnvfmdaceodbcvysdra` reconciled on 2026-12-20/21 through migration `0027`).
Real-data, A-08, and device-test gates remain open.

> **Hosted Supabase verified (2026-12-20/21):** Migrations `0001`–`0027` are
> applied and reconciled (`db push --remote --dry-run` reports up to date). All
> 8 Edge Functions are deployed and active (`mux-upload` redeployed with
> `0027_story_notes.sql`, `mux-upload-status` v8, `mux-webhook` v8,
> `mux-playback-token` v8, `story-cleanup` v15, `reader-invitations` v15,
> `reader-invitation-preview` v6, `story-prompts` v1). All 8 Mux secrets
> (`MUX_UPLOAD_ENABLED=on`, `MUX_TEST_MODE=off`, token, signing key, webhook
> secret, origin) and `READER_INVITATION_RECIPIENT_HMAC_KEY` are set; `pg_cron`
> runs `story-cleanup-sweep`, `purge-closed-reader-invitations`, and
> `purge-client-failure-events`. Shareable invite links (`create_link`) work
> without Resend or the email allowlist as of 2026-12-24; email invites (Resend
> keys/allowlist) and Prompt Spark (Gemini keys) remain disabled. End-to-end
> iPhone TestFlight verification is still pending.

Parent Settings (migrations `0021_parent_settings.sql` through
`0023_link_invitation_recipient_limits.sql`) adds child editing, private
`child-photos` storage, and child-scoped share links. Migration
`0027_story_notes.sql` restores synced listener notes (`stories.note`,
`UPDATE`-only for `authenticated`, sanitized ≤280 chars across Storage and Mux).
Recent app updates add the compact Record HUD, live upload progress bar,
1-tap **Story Time** kid listening mode (with a 2-second hold-to-exit lock and
hidden adult controls during playback), local ID-only **New** Story badges,
midnight-theatre Story Player styling, and Parent-as-Reader visibility on
Bookshelf counts and the Readers screen. A replaced photo is
unreadable, and share links use the same recipient rate limits as email.
Email invitations stay on the Resend path and remain gated by
`EXPO_PUBLIC_READERS=on`.
Expo Go with local demo auth can open the settings screens; uploading a photo,
creating an invite link, and accepting one require the hosted Supabase preview.

This describes checked-in implementation, not proof of hosted deployment. See the
[local baseline](../testing/local-baseline-2026-10-17.md).

Reader invitations (migration 0014, the `reader-invitations` Edge Function, and
Readers management/acceptance UI) are on master from PR #71, merged 2026-10-23
at `d7fc92c`. The invitation hardening (PR #75, migration 0015) merged on
2026-10-28 at `8f4c2e7`. Creator delete/restore and Recently Deleted (PR #79,
migration 0016) and deletion-list title normalization (PR #81, migration 0017)
are on master. Real recipients remain blocked until all five gates are met:
(1) configure the server-side recipient allowlist; (2) deploy and verify the
rate limits added in PR #75; (3) complete A-08 processor sign-off — the Resend
entry is with Garnet; (4) schedule `purge_closed_reader_invitations`; and
(5) counsel sign-off. Provider choice remains pending with Jake. Real
test-inbox addresses belong only in the server allowlist
environment setting (the Edge Function secret), never in the repository, docs,
or tests.

## Merged

Merged PRs on master include #2–#7 and #17–#81 (#8–#16 are issues, not PRs).
Recent implementation beyond the previous PR #76 snapshot:

- **#51:** Your Library → Bookshelf → Story navigation, optional owner-edited
  titles, guided recording, and durable recording segments.
- **#53:** native bundled-sample playback and Player Back/recovery fixes.
- **#54:** synthetic Supabase preview: magic-link sign-in for pre-provisioned
  accounts, private Storage, reservations, publication, and signed playback URLs.
- **#55:** cloud soft-delete/unlink/restore and server cleanup with 30-day purge
  logic. Hosted deployment/scheduling and operational verification remain separate.
- **#59:** multi-Bookshelf publication, persisted draft picks, owner controls,
  local-only note editing, and direct Story/link insert lockdown through migration 0010.
- **#61:** Parent recording, review-time recipient selection, SHA-256 media
  integrity checks, and iOS backup-exclusion support. Device verification and
  hosted SQL execution remain outstanding.
- **#62:** Parent profile and Child/Bookshelf setup, plus link-only reuse of
  existing Stories across owned Bookshelves. Hosted migration/SQL verification
  remains outstanding.
- **#63:** Mux webhook finalization, upload-status polling, signed playback
  tokens, and web HLS for the synthetic sample-clip preview. Hosted deployment
  and upload/playback verification remain outstanding.
- **#64:** plan reconciliation after the Mux code merge; hosted and device gates remain.
- **#65:** POSIX shell compatibility for Entire hooks; tooling only.
- **#66:** Parent Readers/invitation preview screens, curated book/prompt
  selection UI, and bundled Watercolor Garden illustrations. Invitations are
  not persisted or sent; book selection is fixture-backed and session-only.
- **#67–#68:** documentation coverage and Expo validation command guidance.
- **#69–#70:** read-only Moguo status tracking and Zidane/FFIX team guidance.
- **#71:** Reader invitation persistence/lifecycle, invitation email, and Readers
  management/acceptance UI.
- **#72:** agent team review and merge workflow.
- **#73:** Entire tooling lockdown; tooling only.
- **#74:** agent-team and Entire hardening follow-up; process docs and tooling.
- **#75:** Reader invitation hardening: `#token=` link capture and URL
  cleanup, one-hour pending-invitation storage, rate limits, and
  status-dependent resend errors. Real-recipient gates remain.
- **#76:** record-process decision updates; docs only.
- **#77:** Reader invitation follow-ups from #75 (no resend loop on
  expired/declined, pending-invite expiry and sign-out race, drift-register UI).
- **#78:** drift/decision documentation and config (Garnet).
- **#79:** Recently Deleted UI and local soft delete/restore (Freya’s design),
  migration 0016 creator delete/restore. Hosted application of 0016 and
  `story-cleanup` scheduling remain unverified.
- **#80:** Playwright web UI test harness and row mapping (Eiko).
- **#81:** migration 0017 deletion-list title normalization, Playwright/e2e
  coverage, CI artifact hardening, and product-copy alignment. Hosted
  verification of 0016/0017 and Edge Functions remains open.
- **#48, #52, #56–#58, #60:** related product decisions and planning updates.

Earlier milestones:

- **#35:** local Story storage and drafts, with recovery state behind the repository boundary.
- **#36:** recovery follow-ups for missing or corrupt manifests, restored recordings, and protected media.
- **#37:** on-device camera recording, interruption handling, and durable pending-take recovery.
- **#38:** native stack headers and back navigation for the existing Bookshelf, recording, and Story routes; light-mode lock and haptics. Your Library and multi-Bookshelf navigation followed in #51/#59.
- **#39:** draft review take playback and optional note to the listener (merged). Listener notes are in product; the PRD requirement is recorded.
- **#42–#43:** Watercolor Garden tokens, fonts, and screen restyle; app icon and splash.
- **#44–#45, #47:** development-only Supabase auth/read/RLS scaffold, SecureStore sessions, link configuration, draft expiry cleanup, and the A-06 3-day expiry warning and day-7 reminder.
- **#46:** A-06 draft expiry decision docs.
- **#49:** hosted wiring: `com.alipeace.familystory` package ID, EAS profiles, App Links on story.peaces.lol, hosted RLS script.
- **#50:** Reader-scoped Story lists in fixture, local, and Supabase reads; signed-out remote screens fail closed.
- **#40:** project plan docs (merged). Ali's follow-up on master (`1dd8e5e`) moved the PRD to `docs/design/product-requirements.md` and added the design archive entry point, tokens, AGENTS.md, FigJam snapshot, and chair-fabric reference.

The Expo Router app is in [apps/app](../../apps/app/) on **Expo SDK 58**
(React Native 0.88), aligned so current store Expo Go can open the project.
Local auth and the local repository remain defaults outside the synthetic
internal preview. Expo Go remains local/demo auth only (`auth-redirect.ts`
rejects `exp://`). The hosted Storytime Supabase project exists, but its
current migration/function state has not been verified from this worktree. The
preview accepts only the bundled sample clip as a single MP4; camera recordings
and segmented Stories stay on the device. PR #63 has merged Mux webhook
finalization and signed playback into master, but the hosted project's
migration and function state has not been verified. Migrations through 0017 are
on master (0011 Parent recording, 0012 Parent setup, 0013 Mux finalization,
0014 Reader invitations, 0015 invitation limits, 0016 creator delete/restore,
0017 deletion-list titles). A merge does not establish hosted rollout.

## Next work

Next planned work (unblocking most first):

1. Verify hosted migration history through 0017, run the SQL/RLS suites, deploy
   the Mux and story-cleanup functions (apply/verify 0016 before deploying
   `story-cleanup`; apply 0017 with the release), configure secrets, and
   complete a synthetic cross-session upload/playback smoke check. See the
   [Supabase handoff](../../supabase/README.md).
2. Complete physical-device recording/recovery/auth validation, compile and
   verify iOS backup exclusion, test interrupted media promotion, and measure
   recording limits. Checksums are implemented; device evidence is still
   required.
3. Reader invitations/management (10) and the PR #75 hardening are on master.
   Complete the five gates above before real recipients. Persist
   Book/Personal Story selection (11), then finish the remaining sharing and
   deletion/recovery work (12). Recently Deleted is built in PR #79, per
   Freya’s design: Your Library lists creator-deleted Stories with title, days
   remaining, and Restore; Parent removal restore stays on the Story page.
   Library search and Parent notifications remain deferred from MVP under
   DRIFT-13; see [decisions](decisions.md).
4. Rehearse production runbooks, backup/restore and privacy operations, and
   complete real-data approvals (13) before opening any production gate.

The Watercolor Garden direction was selected on 2026-10-15; see [decisions](decisions.md) and the [mockups](assets/watercolor-garden/). Jake's 2026-10-15 answers closed P-02, P-05, P-06, A-07, and the A-08 product defaults (Freya/counsel gates remain). Full sequence and gates: [roadmap](roadmap.md); PR/blocker status: [progress](progress.md).

## Current limits and gates

- The internal preview can use Supabase; production EAS configuration keeps the
  hosted gate closed. All current test content is synthetic. Migrations through
  0017 are on master; invitation hardening (0015) merged in PR #75; creator
  delete/restore (0016) in PR #79; deletion-list titles (0017) in PR #81.
  Hosted migration history and function deployments have not been verified. A
  merged PR is not evidence of hosted rollout.
- A local production build has no sign-in or sign-out (it always shows the signed-out state, e.g. “Sign in to see Your Library.”), because local mode is a local check only and real use will go through Supabase builds once the hosted gates in this section open; the __DEV__-only demo login panel provides fixture sign-in in development builds, while the synthetic preview uses Supabase magic-link. Hosted sign-out, and a Supabase `SIGNED_OUT` event received from a sign-out started elsewhere, clear the pending invitation (best effort).
- Real cloud family media is blocked pending Freya's privacy sign-off, counsel review of the Jake-approved US-only A-08 defaults, processor terms, and retention/deletion confirmation.
- Real iOS family recordings are blocked until the local backup-exclusion module and source-promotion handling are compiled and verified on a physical iPhone.
- Ordinary unsent local drafts expire after 14 days from creation; the 3-day expiry warning and day-7 reminder (both decided by Jake, 2026-10-15) are implemented on the Bookshelf (PR #47). Restored and recovered drafts do not auto-expire. See the A-06 memo and PR #36 behavior notes in [progress](progress.md). The recorder requests 10 Mbps at 720p; its actual output bitrate still needs physical-device measurement.
- Segment-based recording and local SHA-256 integrity checks are implemented.
  A force-quit during an active recording is not promised to recover; native
  compilation and physical-device verification remain open.
- The recording and recovery paths still need physical iOS and Android validation. The [recording recovery checklist](../testing/recording-recovery-spike.md) remains the evidence guide.
- A-07 baseline is decided (iOS 17+, Android 10+, current Chrome/Safari/Firefox; system text scaling and screen-reader labels; no captions in v1). Native playback, Safari, keyboard, and screen-reader evidence are still needed.
- Roadmap 18's original SVG artwork landed in PR #66. Visual acceptance at supported phone/browser sizes remains unverified.

The PRD remains the product behavior and copy source ([docs/design/product-requirements.md](../design/product-requirements.md)). Architecture choices and pending gates are in the [decision register](../architecture/decision-register.md).
