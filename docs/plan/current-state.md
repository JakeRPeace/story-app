# Current state

**Snapshot:** 2026-10-15, master at 2aecc2e (PR #50).

## Merged

Merged PRs on master: #2–#7 and #17–#50 (#8–#16 are issues, not PRs). Recent milestones:

- **#35:** local Story storage and drafts, with recovery state behind the repository boundary.
- **#36:** recovery follow-ups for missing or corrupt manifests, restored recordings, and protected media.
- **#37:** on-device camera recording, interruption handling, and durable pending-take recovery.
- **#38:** native stack headers and back navigation for the existing Bookshelf, recording, and Story routes; light-mode lock and haptics. The full Your Library and multi-Bookshelf journeys remain unimplemented.
- **#39:** draft review take playback and optional note to the listener (merged). Listener notes are in product; the PRD requirement is recorded.
- **#42–#43:** Watercolor Garden tokens, fonts, and screen restyle; app icon and splash.
- **#44–#45, #47:** development-only Supabase auth/read/RLS scaffold, SecureStore sessions, link configuration, draft expiry cleanup, and the A-06 3-day expiry warning and day-7 reminder.
- **#46:** A-06 draft expiry decision docs.
- **#49:** hosted wiring: `com.alipeace.familystory` package ID, EAS profiles, App Links on story.peaces.lol, hosted RLS script.
- **#50:** Reader-scoped Story lists in fixture, local, and Supabase reads; signed-out remote screens fail closed.
- **#40:** project plan docs (merged). Ali's follow-up on master (`1dd8e5e`) moved the PRD to `docs/design/product-requirements.md` and added the design archive entry point, tokens, AGENTS.md, FigJam snapshot, and chair-fabric reference.

The Expo Router app is in [apps/app](../../apps/app/). Current screens cover the fixture Bookshelf, recording, draft review, and Story Player. The app has synthetic Stories and sample clips, a local Story store, camera recording, recovered-recording flows, and optional listener notes. Local auth and the local repository are the defaults. A development-only Supabase auth/read/RLS scaffold exists; there is no hosted Supabase project and no Mux upload or playback flow.

## Next work

Next planned work (unblocking most first):

1. Your Library → Bookshelf → Story product navigation ([roadmap §1](roadmap.md#1-navigation--your-library--bookshelf--story)), then the Supabase + Mux free-tier milestone.

The Watercolor Garden direction was selected on 2026-10-15; see [decisions](decisions.md) and the [mockups](assets/watercolor-garden/). Jake's 2026-10-15 answers closed P-02, P-05, P-06, A-07, and the A-08 product defaults (Freya/counsel gates remain). Full sequence and gates: [roadmap](roadmap.md); PR/blocker status: [progress](progress.md).

## Current limits and gates

- The checked-in app remains local-only until the cloud milestone is implemented. All current test content is synthetic.
- Real cloud family media is blocked pending Freya's privacy sign-off, counsel review of the Jake-approved US-only A-08 defaults, processor terms, and retention/deletion confirmation.
- Real iOS family recordings are blocked until a development-build configuration excludes saved media from iCloud backup and that behavior is verified on a physical iPhone.
- Ordinary unsent local drafts expire after 14 days from creation; the 3-day expiry warning and day-7 reminder (both decided by Jake, 2026-10-15) are implemented on the Bookshelf (PR #47). Restored and recovered drafts do not auto-expire. See the A-06 memo and PR #36 behavior notes in [progress](progress.md). The recorder requests 10 Mbps at 720p; its actual output bitrate still needs physical-device measurement.
- Segment-level recording and checksums are not implemented. A force-quit during an active recording is not promised to recover.
- The recording and recovery paths still need physical iOS and Android validation. The [recording recovery checklist](../testing/recording-recovery-spike.md) remains the evidence guide.
- A-07 baseline is decided (iOS 17+, Android 10+, current Chrome/Safari/Firefox; system text scaling and screen-reader labels; no captions in v1). Native playback, Safari, keyboard, and screen-reader evidence are still needed.

The PRD remains the product behavior and copy source ([docs/design/product-requirements.md](../design/product-requirements.md)). Architecture choices and pending gates are in the [decision register](../architecture/decision-register.md).
