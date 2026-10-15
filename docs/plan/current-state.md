# Current state

**Snapshot:** 2026-10-15, master at 32ef462 (PR #38).

## Merged

Merged PRs on master: #2–#7 and #17–#38 (#8–#16 are issues, not PRs). Recent milestones:

- **#35:** local Story storage and drafts, with recovery state behind the repository boundary.
- **#36:** recovery follow-ups for missing or corrupt manifests, restored recordings, and protected media.
- **#37:** on-device camera recording, interruption handling, and durable pending-take recovery.
- **#38:** native stack headers and back navigation for the existing Bookshelf, recording, and Story routes; light-mode lock and haptics. The full Your Library and multi-Bookshelf journeys remain unimplemented.

The Expo Router app is in [apps/app](../../apps/app/). Current screens cover the fixture Bookshelf, recording, and Story Player. The app has synthetic Stories and sample clips, a local Story store, camera recording, and recovered-recording flows. Sign-in is a development-only identity behind an AuthProvider seam. No cloud service is configured yet.

## Next work

In flight: [PR #39](https://github.com/ali-peace/story-app/pull/39) (draft review: take playback + optional note to listener) is an open draft, waiting on Beatrix's recheck. #36, #37 and #38 (navigation and HIG pass) are merged. Remaining planned work:

- Your Library → Bookshelf → Story product navigation, including multiple Bookshelves and preserving the originating Bookshelf in Player navigation. PR #38 added stack navigation for the current fixture routes.
- A Watercolor Garden UI pass, including the design language, tokens, and fonts.
- Draft status and review playback for saved or recovered drafts: in progress in PR #39. Listener notes are pending Jake's decision on #39: either add a PRD requirement or drop the note from #39 (see [open questions](open-questions.md)).
- The next backend milestone: Supabase email magic-link Auth and database plus Mux video on free tiers, behind the existing seams. This supersedes local-only as the next step, while the local repository remains the fallback implementation.

The Watercolor Garden direction was selected on 2026-10-15; see [decisions](decisions.md) and the [reference images](assets/bookshelf.png) and [record screen](assets/record.png). The full sequence and gates are in the [roadmap](roadmap.md), and current PR/blocker status is in [progress](progress.md).

## Current limits and gates

- The checked-in app remains local-only until the cloud milestone is implemented. All current test content is synthetic.
- Real cloud family media is blocked pending Freya's privacy sign-off, A-08 region and vendor checks, processor terms, and retention/deletion confirmation.
- Real iOS family recordings are blocked until a development-build configuration excludes saved media from iCloud backup and that behavior is verified on a physical iPhone.
- Ordinary unsent local drafts expire after 14 days from creation; the day-7 reminder is not implemented. Restored and recovered drafts do not auto-expire. See the A-06 memo and PR #36 behavior notes in [progress](progress.md). The recorder requests 10 Mbps at 720p; its actual output bitrate still needs physical-device measurement.
- Segment-level recording and checksums are not implemented. A force-quit during an active recording is not promised to recover.
- The recording and recovery paths still need physical iOS and Android validation. The [recording recovery checklist](../testing/recording-recovery-spike.md) remains the evidence guide.
- A-07 browser, OS, and accessibility support baselines remain open. Native playback, Safari, keyboard, and screen-reader behavior need evidence.

The PRD remains the product behavior and copy source. Architecture choices and pending gates are in the [decision register](../architecture/decision-register.md).
