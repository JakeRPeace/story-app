# A-08 Region, data residency, backups, and storage: recommendation memo

**Date:** 2026-10-14  
**Status:** Recommendation for Jake. Privacy points are **Freya to confirm** (she owns A-06 and the privacy side of A-08). Not legal advice.  
**Register entry:** [A-08](../architecture/decision-register.md) ("Needed before the first production vertical slice")  
**Related:** [A-04 backend memo](A-04-backend.md) (recommends Supabase + Mux)

## Context and constraints

| Constraint | Source |
|---|---|
| Set operating region, residency needs, video retention/backup, storage cost envelope, and scale; these constrain provider choice | Register A-08 |
| A-05 retention default is approved but gated on A-08 and legal review (COPPA/GDPR, child-data ownership, backup retention) | Register A-05; PRD §16 item 8 |
| Erasure deletes media everywhere: thumbnails, playback versions, CDN and offline copies; 30-day recovery window; formal erasure within 30 days; restores reapply later deletions | Register A-05 |
| A child has no account; the Parent's account/device is used for child viewing | Register, "Decisions already reflected in the product baseline"; PRD §4 "Child" |
| Parent account deletion removes their Library, Bookshelves, and child data | Register A-05 |
| Private media, no public permanent URLs; playback only after authorization | Platform rec, "A suitable initial architecture boundary" item 4 |
| Unfinished uploads expire on a schedule set with A-06 | Register A-05; A-06 |
| No real family media in testing | Spike checklist, "Privacy rules for the spike" |

## Recommended default

**Single US region for launch (one US region for the Supabase project and US storage for Mux media, if offered), no residency guarantees beyond that, encrypted daily database backups retained at most 30 days, and video originals plus renditions kept for the life of the Story with no separate media backup.**

- **Region:** US, matching an assumed US-first family audience. Freya to confirm the launch audience.
- **Account holder for child data:** the Parent is the account holder and controls the child's name, avatar, and Bookshelf; the child has no account (baseline). Freya to confirm this holds under COPPA (verifiable parental consent may be required because Stories show and name a child).
- **Backups:** database backups expire within 30 days, so an erased record leaves every backup by day 30, consistent with A-05's 30-day formal erasure. Restores reapply a deletion log (A-05).
- **Media:** the video service's asset is the only media copy; deleting it removes renditions and thumbnails; signed playback URLs are short-lived so CDN copies expire. Deleted-asset retention at the vendor: Freya to confirm with the vendor.
- **Unfinished uploads:** expire after a short window (proposal: 7 days, tied to A-06).
- **Scale envelope:** plan for a beta of tens of households; revisit at real usage.

## Alternatives

1. **EU region (or EU + US split) from day one.** Simplifies GDPR residency questions for EU families; adds operational cost and may limit vendors; split regions complicate shared Bookshelves across countries.
2. **Self-managed storage with longer backups (e.g. object storage with versioning and 90-day backups).** Stronger disaster recovery; conflicts with A-05's 30-day erasure unless backups are purged or crypto-shredded, and conflicts with the A-04 default.

## Cost and tradeoffs

No pricing pages were fetched; all costs are **estimate needed** once A-06 sets length/quality and the beta size is known.

| | Recommended: US, 30-day backups | Alt 1: EU / split | Alt 2: Self-managed, 90-day |
|---|---|---|---|
| Fit with A-05 30-day erasure | Good | Good | Poor without crypto-shredding |
| Fit with A-04 (Supabase + Mux) | Good | Depends on vendor EU support | Poor |
| GDPR residency comfort | Fair (needs transfer terms) | Good | Depends on region |
| Disaster recovery | Fair | Fair | Strong |
| Storage cost drivers | Minutes stored, renditions, minutes streamed: estimate needed | Same, plus second region | Lower unit cost, more ops: estimate needed |

## What it unblocks

- Lifts the legal gate on A-05 once Freya and legal confirm, so deletion can be built.
- Confirms A-04 provider regions and backup settings.
- Production deployment and P-06 backup/restore ownership.

## Open questions for Freya

1. Launch audience and region: US only, or must EU families be supported at launch?
2. Is the Parent the account holder for all child data (name, avatar, Stories showing the child), and does COPPA require verifiable parental consent here?
3. Does a Reader's recording of a child count as the child's data, the Reader's, or both, for erasure requests?
4. Is a 30-day database backup expiry acceptable, and must erasure reach backups within 30 days or may backups age out?
5. What deleted-asset retention do the video and database vendors keep, and is it within A-05's window?
6. Do we need a data processing agreement and transfer terms with each vendor?
7. Unfinished-upload expiry (with A-06): is 7 days right?

**Jake: approve / change** — Approve a single US region, 30-day backup expiry, and single-copy media at the video service, pending Freya's confirmations? ______
