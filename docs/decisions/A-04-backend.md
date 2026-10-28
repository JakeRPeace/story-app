# A-04 Backend shape and ownership: recommendation memo

> **Status note:** Decided for the next milestone (Jake, 2026-10-15, relayed by Zidane): the next milestone after navigation, UI, and draft status/review playback is Supabase email magic-link Auth and database plus Mux video on free tiers. This supersedes local-only as the next step; the current local repository and AuthProvider remain available behind their seams. **Ordering superseded (Jake, 2026-10-28, relayed by Cid; okayed by Jake on #76 in Project Storytime, 2026-10-28 9:00 AM ET):** the early plan to finish UI work before Supabase is superseded; Supabase and Mux work started on 2026-10-15. See the [decision register](../architecture/decision-register.md).

**Date:** 2026-10-14  
**Status:** Provider pair selected by Jake for the next milestone. No hosted Supabase project or complete Mux-backed product flow is configured; a development-only Supabase scaffold exists (PR #44/#45/#47); A-08 and Freya/counsel privacy gates still apply before family media.
**Register entry:** [A-04](../architecture/decision-register.md) ("Needed before the first production vertical slice"), issue #10  
**Related:** [A-08 region, residency, and storage memo](A-08-region-residency-storage.md)

## Context and constraints

| Constraint | Source |
|---|---|
| Email magic-link sign-in first; Apple and Google later, without reworking accounts | Register A-03; PRD §16 item 1 |
| Server-side access follows each person's Parent/Reader membership per Bookshelf | Register A-03; PRD §10.1-10.2 |
| Mobile and web share one API boundary and the same authorization rules | Register A-04; Platform rec, "A suitable initial architecture boundary" item 3 |
| Web playback ships in v1 (watching only, no recording) | Register A-02 |
| Phones only; no tablet layout | Register A-07 |
| Stories are video: private storage, upload, transcoding, authorized streaming; no public, permanent media URLs | Platform rec, "A suitable initial architecture boundary" item 4; issue #10 |
| A Story is stored once and linked to many Bookshelves | Platform rec, item 5; PRD §10.5 |
| Resumable/chunked upload plus an idempotency key; exactly one Story and one Parent notification per submission | Platform rec, item 6; spike checklist rows 14-18 (docs/testing/recording-recovery-spike.md, "Scenarios") |
| Deletion reaches thumbnails, playback versions, CDN and offline copies; 30-day recovery window; restores reapply later deletions | Register A-05 (approved, legal-gated) |
| Provider choice is constrained by region/residency/cost | Register A-08 |
| Screens do not call a cloud SDK directly (`StoryRepository`, `MediaUploader` boundaries) | Platform rec, "Repository setup" |

The platform recommendation does not name a backend vendor; it asks for a replaceable backend with server-enforced authorization and private media (Platform rec, "A suitable initial architecture boundary"). The memo picks the lowest-effort shape that keeps that boundary.

## Selected provider pair and architecture

**Managed Postgres BaaS (Supabase) for accounts, data, and access rules, plus a dedicated video service (Mux) for upload, transcoding, and signed playback, with a thin server API layer (Supabase Edge Functions) in front of both.**

- **Accounts:** Supabase Auth email magic link now; Apple and Google are added as identity providers on the same user record later (A-03).
- **Access:** Postgres tables for people, Bookshelves, memberships, Stories, and Story-to-Bookshelf links; row-level security mirrors PRD §10.2, and the API layer re-checks membership before issuing anything.
- **Upload:** the API creates an upload session keyed by the client's idempotency key and returns a Mux direct-upload URL (resumable). A Mux webhook finalizes the Story once; duplicate keys return the existing Story (Platform rec item 6).
- **Playback:** the API issues short-lived signed playback tokens only after a membership check; HLS works on iOS, Android, and web (A-02).
- **Deletion:** the owning Reader's delete soft-deletes the Story (hidden immediately, restorable for 30 days); a Parent's removal unlinks one Bookshelf. When the 30 days end, or a Story has had no links for 30 days, a server sweep removes database rows, every Storage object under the Story prefix (including orphaned segments), and Mux assets found by passthrough, and records a tombstone so restores reapply it (A-05; Jake, 2026-10-16).
- **Notifications:** API layer sends one Parent in-app notification after finalization, deduplicated by Story ID. In-app-only delivery is decided (Jake, 2026-10-15); Story tap-through is **Assumption (logged)**; no push or email channel is planned for MVP.

## Alternatives

1. **Firebase (Auth + Firestore + Cloud Storage + Functions) with Cloudflare Stream.** Strong mobile SDKs and magic-link auth. Firestore's document model and security rules fit contextual many-to-many memberships less naturally than SQL; region is fixed per project.
2. **Custom API on a cloud provider (e.g. Node/TypeScript on AWS: Cognito or a library for auth, RDS Postgres, S3 multipart upload, MediaConvert + CloudFront signed URLs).** Most control over residency, backups, and deletion; much more to build and operate (transcoding pipeline, CDN signing, auth flows) before the first slice.

## Cost and free-tier cross-check (2026-10-15)

The detailed comparison is in [backend-pricing.md](backend-pricing.md). Supabase Free is $0 and lists 50,000 MAU, 500 MB database, 1 GB file storage, 5 GB egress, and a pause after one week without activity. Keep video out of Supabase Storage. The pricing note does not establish that Free provides A-08-compliant encrypted backups and restore controls; confirm before real family media.

Mux Free allows up to 10 stored assets and 100,000 delivery minutes per month; basic encoding is free, but the player has Mux branding. A 50-video/250-minute pilot exceeds the 10-asset cap. The pricing comparison estimates $0.60 storage for 250 minutes, covered by Mux's $20 monthly PAYG credit, but PAYG requires a card. The initial integration proof therefore stays within 10 stored assets until testing nears the 10-video limit; paid usage is deferred to that trigger (Jake, 2026-10-15). Supabase Pro starts at $25/month and is outside the free-tier milestone. Custom SMTP and its cost are also not included in the comparison.

## What it unblocks

- The persistent vertical slice: Reader signs in, records, uploads with retry-safe finalization, Parent watches on mobile and web (Platform rec, "First milestone").
- A real server for the recording-recovery spike instead of a throwaway stub (spike checklist, "Prerequisites").
- A concrete deletion path for A-05 and inputs for A-08.

## Open questions

1. Get Mux's media storage region, and each Mux subprocessor's region, in writing (see the storage note above).
2. Can the video service's backups and deleted-asset retention meet the A-05 timeline (purge begins at day 30)? Needs vendor confirmation.
3. Web auth will use the same Supabase account on mobile and web, with a magic-link callback to the requesting client and short-lived Mux playback tokens after membership checks. Wrong-client links are rejected, a different signed-in account must be confirmed before replacement, only allow-listed callback URLs are accepted, and unsafe return routes fall back to Your Library (**Assumption (logged)**; validate redirects before beta, see Register A-03).
4. Maximum Story length and size (A-06) set the cost envelope.
5. **P-06 decided (Jake, 2026-10-15, relayed by Zidane):** Jake and Ali own operations; EAS for builds/releases; Supabase built-in backups; family email inbox for privacy requests.

**Decision:** Supabase + Mux on free tiers for the next milestone (Jake, 2026-10-15, relayed by Zidane). A-08 privacy, region, backup, and vendor terms remain prerequisites before real family media.
