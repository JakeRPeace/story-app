# A-04 Backend shape and ownership: recommendation memo

> **Status note:** Decided 2026-10-14 (Jake): local-only for the proof of concept; Supabase + Mux is the planned swap if it ever launches. See the [decision register](../architecture/decision-register.md).

**Date:** 2026-10-14  
**Status:** Recommendation for Jake. Not approved; nothing here is built yet.  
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

## Recommended default

**Managed Postgres BaaS (Supabase) for accounts, data, and access rules, plus a dedicated video service (Mux) for upload, transcoding, and signed playback, with a thin server API layer (Supabase Edge Functions) in front of both.**

- **Accounts:** Supabase Auth email magic link now; Apple and Google are added as identity providers on the same user record later (A-03).
- **Access:** Postgres tables for people, Bookshelves, memberships, Stories, and Story-to-Bookshelf links; row-level security mirrors PRD §10.2, and the API layer re-checks membership before issuing anything.
- **Upload:** the API creates an upload session keyed by the client's idempotency key and returns a Mux direct-upload URL (resumable). A Mux webhook finalizes the Story once; duplicate keys return the existing Story (Platform rec item 6).
- **Playback:** the API issues short-lived signed playback tokens only after a membership check; HLS works on iOS, Android, and web (A-02).
- **Deletion:** one server-side deletion job removes the Mux asset (renditions and thumbnails), database rows, and records a tombstone so restores reapply it (A-05).
- **Notifications:** API layer sends Parent notifications after finalization, deduplicated by Story ID (P-03 still decides the channel).

## Alternatives

1. **Firebase (Auth + Firestore + Cloud Storage + Functions) with Cloudflare Stream.** Strong mobile SDKs and magic-link auth. Firestore's document model and security rules fit contextual many-to-many memberships less naturally than SQL; region is fixed per project.
2. **Custom API on a cloud provider (e.g. Node/TypeScript on AWS: Cognito or a library for auth, RDS Postgres, S3 multipart upload, MediaConvert + CloudFront signed URLs).** Most control over residency, backups, and deletion; much more to build and operate (transcoding pipeline, CDN signing, auth flows) before the first slice.

## Cost and tradeoffs

Cost figures are **not** given: no pricing pages were fetched for this memo. Treat every cost line as **estimate needed** once A-08 sets scale.

| | Recommended: Supabase + Mux | Alt 1: Firebase + Cloudflare Stream | Alt 2: Custom on AWS |
|---|---|---|---|
| Build effort to first slice | Low | Low | High |
| Fit for membership rules | Good (SQL + row-level security) | Fair (document rules) | Good (your own code) |
| Resumable upload + idempotency | Mux direct upload; idempotency in our API | Stream tus upload; idempotency in Functions | S3 multipart; all ours |
| Signed web playback | Built in | Built in | Build with CloudFront signing |
| Deletion across renditions/thumbnails | One asset delete per Story | One video delete per Story | We must track every object |
| Backup/residency control (A-08) | Region chosen per project; media region per vendor (check) | Region per project; Stream is global edge (check) | Full control |
| Lock-in | Moderate; Postgres is portable | Higher | Lowest |
| Running cost | Estimate needed: per-minute encode/store/stream + DB tier | Estimate needed: per-minute store/deliver + usage | Estimate needed: lower unit cost, higher ops time |

## Media storage region (Freya, 2026-10-14)

Mux says it processes personal data in the US and uses the EU-US Data Privacy Framework for EU data; its EU ingest option (Germany) covers Mux Data viewer analytics, not stored video, and public docs show no selectable media storage region. **Assume Mux stores media in the US**, which fits A-08's US-only launch, and confirm the region and each subprocessor's region in writing. If EU residency is ever required, Mux may not fit (re-check, or use alternative 2 or an EU-capable provider). **Do not enable the Mux Data player SDK**; if it is ever enabled, send only opaque IDs, never titles, names, or Story metadata.

## What it unblocks

- The persistent vertical slice: Reader signs in, records, uploads with retry-safe finalization, Parent watches on mobile and web (Platform rec, "First milestone").
- A real server for the recording-recovery spike instead of a throwaway stub (spike checklist, "Prerequisites").
- A concrete deletion path for A-05 and inputs for A-08.

## Open questions

1. Get Mux's media storage region, and each Mux subprocessor's region, in writing (see the storage note above).
2. Can the video service's backups and deleted-asset retention meet A-05's 30-day erasure? Needs vendor confirmation.
3. Web auth sub-questions from #10 remain open: how one person uses mobile and web, and how private web playback is authorized (Register A-03).
4. Maximum Story length and size (A-06) set the cost envelope.
5. Who owns operations, monitoring, and backups (P-06)?

**Jake: approve / change** — Approve Supabase + Mux with a thin API layer as the A-04 default? ______
