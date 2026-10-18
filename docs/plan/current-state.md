# Current state

**Snapshot:** 2026-10-17, source revision `d1828cb` (master through PR #59,
including #60). This describes checked-in implementation, not proof of hosted
deployment. See the [local baseline](../testing/local-baseline-2026-10-17.md).

**Draft PR #61:** branch `codex/readiness-followups` at `43f70b5` (implementation
commit `44ccf88`) adds Parent
recording and review-time recipient selection, media-integrity checks, iOS
backup-exclusion handling, hosted SQL test discovery/read-only checks, and
operational runbooks. The [recipient report](../testing/recipient-flow-2026-10-17.md),
[recording report](../testing/recording-reliability-2026-10-17.md), and
[hosted report](../testing/hosted-readiness-2026-10-17.md) describe the evidence
and remaining limits. The final manifest sweep still has a pending-write
retry/discard assertion failure. Hosted SQL execution and physical-device
behavior remain unverified; no hosted changes have been made.

**Draft PR #62:** branch `codex/roadmap9-parent-setup`, stacked on #61, adds
Parent account/profile completion, atomic Child/Bookshelf setup,
multi-Bookshelf Library data, and link-only reuse of Stories. The current
checks and limits are in the [Parent setup report](../testing/parent-setup-2026-10-17.md).
Migration 0012 and its SQL suite have not been run against hosted state; the
branch's full test sweep still reaches the known pending-write assertion.

## Merged

Merged PRs on master include #2–#7 and #17–#60 (#8–#16 are issues, not PRs).
Recent implementation beyond the previous PR #50 snapshot:

- **#51:** Your Library → Bookshelf → Story navigation, optional owner-edited
  titles, guided recording, and durable recording segments.
- **#53:** native bundled-sample playback and Player Back/recovery fixes.
- **#54:** synthetic Supabase preview: magic-link sign-in for pre-provisioned
  accounts, private Storage, reservations, publication, and signed playback URLs.
- **#55:** cloud soft-delete/unlink/restore and server cleanup with 30-day purge
  logic. Hosted deployment/scheduling and operational verification remain separate.
- **#59:** multi-Bookshelf publication, persisted draft picks, owner controls,
  local-only note editing, and direct Story/link insert lockdown through migration 0010.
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

The Expo Router app is in [apps/app](../../apps/app/). Current screens cover
Your Library, Bookshelves, recording, draft review, and Story playback. Local
auth and the local repository remain defaults outside the internal preview.
A hosted Supabase project is recorded in the deployment docs, but its current
state was not verified by this local review. The synthetic preview accepts
only the bundled sample clip for hosted uploads; camera recordings stay local.
Mux upload-session code exists and is off by default; webhook finalization and
playback-token issuance remain missing. Listener notes remain local; migration
0010 drops the unused cloud note column. Draft PR #61 adds migration 0011 for
Parent recording; Roadmap 9 adds migration 0012 for profiles, Child records,
and Parent setup. Neither migration has been applied to hosted state.

## Next work

Next planned work (unblocking most first):

1. Verify the synthetic hosted flow: reconcile deployed history with migrations
   through 0012, run SQL/RLS suites, deploy/verify cleanup and its schedule, and
   record cross-session publication/playback evidence. See the
   [Supabase handoff](../../supabase/README.md).
2. Complete physical-device recording/recovery/auth validation, verify iOS
   backup exclusion and interrupted promotion behavior, and measure recording
   limits. Local checksum verification and backup-exclusion source code are in
   the follow-up branch; device evidence is still required.
3. Review and merge draft PR #61: Parent recording,
   visible review-time recipient selection, and immediate general recording
   are implemented locally, with migration 0011 pending database validation.
4. Review and validate draft PR #62 for Roadmap 9 Parent setup/Bookshelf
   creation, then build
   invitations/management (10), Book/Personal Story selection (11), and
   remaining sharing/deletion/notification journeys (12), including Recently
   Deleted and durable local undo.
5. Complete production runbooks, restore/privacy rehearsals, real-data approvals
   (13), and Mux finalization/signed playback beyond the Storage preview bridge.

The Watercolor Garden direction was selected on 2026-10-15; see [decisions](decisions.md) and the [mockups](assets/watercolor-garden/). Jake's 2026-10-15 answers closed P-02, P-05, P-06, A-07, and the A-08 product defaults (Freya/counsel gates remain). Full sequence and gates: [roadmap](roadmap.md); PR/blocker status: [progress](progress.md).

## Current limits and gates

- The internal preview can use Supabase; production EAS configuration keeps the
  hosted gate closed. All current test content is synthetic. A merged PR is not
  evidence that migrations, functions, or schedules are deployed.
- Real cloud family media is blocked pending Freya's privacy sign-off, counsel review of the Jake-approved US-only A-08 defaults, processor terms, and retention/deletion confirmation.
- Real iOS family recordings are blocked until the local backup-exclusion module and source-promotion handling are compiled and verified on a physical iPhone.
- Ordinary unsent local drafts expire after 14 days from creation; the 3-day expiry warning and day-7 reminder (both decided by Jake, 2026-10-15) are implemented on the Bookshelf (PR #47). Restored and recovered drafts do not auto-expire. See the A-06 memo and PR #36 behavior notes in [progress](progress.md). The recorder requests 10 Mbps at 720p; its actual output bitrate still needs physical-device measurement.
- Segment-level recording and local SHA-256 integrity checks are implemented on
  the follow-up branch. A force-quit during an active recording is not promised
  to recover; native compilation and physical-device verification remain open.
- The recording and recovery paths still need physical iOS and Android validation. The [recording recovery checklist](../testing/recording-recovery-spike.md) remains the evidence guide.
- A-07 baseline is decided (iOS 17+, Android 10+, current Chrome/Safari/Firefox; system text scaling and screen-reader labels; no captions in v1). Native playback, Safari, keyboard, and screen-reader evidence are still needed.

The PRD remains the product behavior and copy source ([docs/design/product-requirements.md](../design/product-requirements.md)). Architecture choices and pending gates are in the [decision register](../architecture/decision-register.md).
