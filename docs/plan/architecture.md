# Architecture

## Current app

At the 2026-10-15 master snapshot (a42cdae, PR #47), the checked-in Expo Router, React Native, and TypeScript app in [apps/app](../../apps/app/) was a local-default proof of concept with a development-only Supabase scaffold. Its Bookshelf, recording, and Story Player screens used synthetic fixtures and bundled sample media, with the Watercolor Garden restyle and A-06 expiry notices; Your Library and multi-Bookshelf product flows were not yet implemented. That is a historical snapshot; see [current state](current-state.md) for the implementation through PR #63. The browser prototype remains a separate reference surface and must not be changed.

The local StoryRepository and development AuthProvider are the current implementations. They stay selectable behind their interfaces alongside the development-only Supabase providers. Local media uses app-private storage, a manifest, backup/recovery safeguards, and cautious cleanup. Decided target (Freya, 2026-10-16), implemented with Vivi's #51: Story titles are stripped from recovery backups, and a restored item shows the default title. The app has no app-level media encryption; platform file protection is an Assumption (logged) pending device verification. Recording and draft operations stay behind RecordingRepository; playback goes through the existing media adapter.

## Boundaries

- **Story data:** screens use StoryRepository. The contract now allows promise-returning methods (PR #44); screens still read the local repository synchronously until async screen wiring lands. The local adapter remains usable.
- **Authentication:** screens use AuthProvider/useAuth. Local development identities are the default; a development-only Supabase magic-link provider exists behind the same seam (PR #44/#47).
- **Recording and drafts:** camera capture stays in recording components. Local draft files and recovery remain behind RecordingRepository and the local store.
- **Cloud API:** Supabase Auth and Postgres own accounts, memberships, Bookshelves, Stories, and Story-to-Bookshelf availability. Row-level security enforces Parent/Reader permissions. Controlled writes use SECURITY DEFINER RPCs and Edge Functions for publication, deletion/cleanup, Mux finalization, and playback authorization. The internal synthetic preview is implemented; hosted deployment remains unverified.
- **Video:** Mux owns the private media asset, encoding, and playback. Server functions issue direct-upload sessions and short-lived playback authorization. Mux API secrets never ship to clients. Do not enable Mux Data analytics for child or Story views.
- **Fallback behavior:** local adapters remain selectable behind AuthProvider and StoryRepository. A cloud auth, permission, or network error must not silently switch to local fixture data or another identity. Assumption (logged); see the assumptions log.

The current code touchpoints are [StoryRepository](../../apps/app/src/data/story-repository.ts), [local StoryRepository](../../apps/app/src/data/local-story-repository.ts), [RecordingRepository](../../apps/app/src/data/recording-repository.ts), [AuthProvider](../../apps/app/src/auth/auth-provider.tsx), and [domain types](../../apps/app/src/domain/types.ts).

## Supabase + Mux milestone

Draft status/review playback and optional listener notes shipped in #39. Jake's 2026-10-15 decision selected Supabase email magic-link Auth and relational data plus Mux video, initially on free tiers, as the next cloud milestone after the UI and navigation work. Synthetic Auth/Storage preview and Mux finalization/playback implementations have since merged in #54 and #63. The local repository and local AuthProvider remain available behind their seams; hosted rollout and production approval are still pending.

The client will use a public Supabase URL and publishable key from environment configuration. Mux API credentials, signing keys, and webhook secrets stay only in Supabase Edge Function secrets. The client never receives permanent public media URLs. The server checks Bookshelf membership before returning Story data or short-lived playback authorization.

Before real family media is used, the cloud milestone requires Freya's privacy sign-off, A-08 region and processor review, written provider deletion and backup terms, and a verified retention plan. The plan uses synthetic accounts and sample clips until those gates pass. The iOS local-copy backup exclusion must also be verified before real family recordings are retained on an iPhone.

## Free-tier and privacy boundaries

The pricing note estimates Supabase Free at $0 with 50,000 MAU, 500 MB database, 1 GB file storage, and 5 GB egress; projects pause after one week of inactivity. Videos stay in Mux, so Supabase Storage is for metadata only. Mux Free has a 10 stored-asset cap and 100,000 free delivery minutes per month. The proof-of-integration scope stays within 10 stored assets. A 50-video pilot exceeds the Mux Free asset cap: the pricing note estimates 250 stored minutes at about $0.60, covered by a $20 monthly PAYG credit, but PAYG requires a card. These cost figures are Assumption (logged); the 10-asset free-tier scope and the trigger to revisit paid usage near 10 videos are decided (Jake, 2026-10-15); see [pricing comparison](../decisions/backend-pricing.md) and [progress](progress.md).

A-08 remains a prerequisite before real family data: confirm region, processor DPAs and subprocessors, per-asset deletion and backup windows, encrypted database backup retention, and restore-time tombstone handling. Story deletion (Jake, 2026-10-16): owning-Reader soft delete with 30-day restore, Parent unlink of one story_bookshelves row, and a server purge sweep for deleted or unlinked Stories (rows, Storage prefix, Mux by passthrough); cloud part in PR #55. Jake approved the US-only invite beta with A-05 retention rules (2026-10-15, relayed by Zidane); Freya and counsel sign-off are still required before real family media. Mux's 10-asset free cap is fine for testing; paid usage is deferred until testing nears 10 videos (Jake, 2026-10-15). Do not infer that a free plan satisfies A-05/A-08 backup or deletion requirements.

## Recording and privacy

- A-06 draft expiry decided (Jake, 2026-10-15): unsent drafts, including recorded ones, expire 14 days from creation, with a 3-day warning first; the pending take and drafts touched in the last 10 minutes are protected; restored drafts never auto-expire. See [decisions](decisions.md#a-06-draft-expiry-behavior-spec).
- Ordinary local unsent drafts use the current 14-day expiry from creation; the day-7 reminder and 3-day warning (decided by Jake, 2026-10-15) are implemented on the Bookshelf (PR #47). Its exact threshold and dismissal behavior are Assumption (logged). Restored and recovered drafts never auto-expire; only explicit user action deletes them. These are the A-06 roadmap targets, subject to physical-device evidence.
- A finished local draft remains on-device until the cloud server confirms finalization; failed upload does not delete it. Discard and re-record remove only the draft's own accounted media. Recovery flags, corrupt backups, and protected clips fail closed against sweeping.
- Planned for the Supabase + Mux milestone, incomplete server uploads expire 7 days after the last chunk; this is not current behavior. A finished local draft remains until server finalization; the cloud target keeps ordinary local drafts for 14 days and shows a reminder from day 7 plus the 3-day expiry warning (decided by Jake, 2026-10-15). Story deletion follows A-05/P-05 (Jake, 2026-10-16): hidden right away, restorable for 30 days, and the server sweep begins the purge at day 30; a Parent only removes a Story from their own Bookshelf; encrypted database backups age out by day 30, and restores reapply deletion tombstones before serving data. A-05 is gated by A-08/legal review.
- The current recorder requests 4 Mbps video at 720p (Jake, 2026-12-03; previously 10 Mbps). Until physical-device measurements establish the resulting file rate, use about 31 MB/min of video and about 1.02 GB for the 30-minute file-size guard as planning estimates.
- No real family media, real child names, or production credentials in fixtures, tests, logs, screenshots, or documents.

See the [PRD](../design/product-requirements.md), [platform recommendation](../architecture/platform-recommendation.md), [A-04](../decisions/A-04-backend.md), [A-05/A-06 register entries](../architecture/decision-register.md), and [A-08 memo](../decisions/A-08-region-residency-storage.md).
