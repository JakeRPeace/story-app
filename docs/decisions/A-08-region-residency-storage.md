# A-08 Region, data residency, backups, and storage: recommendation memo

> **Deletion (Jake, 2026-10-16):** a deleted Story is hidden right away, restorable for 30 days, and the server sweep begins the purge at day 30. Only the owning Reader deletes a Story everywhere; a Parent removes it only from their own Bookshelf (one story_bookshelves row), and a Story with no links left follows the same 30-day timeline.
>
> **Status note:** Jake's product defaults are decided (2026-10-15, relayed by Zidane): US-only invite beta with A-05 retention rules. Still gated on Freya and counsel sign-off before real family media — those gates are not decided. Mux's 10-asset free cap is fine for testing; paid usage is deferred until testing nears 10 videos (Jake, 2026-10-15). Freya privacy sign-off, region and processor review, written vendor deletion/backup windows, and restore behavior must still be confirmed before real family media. See the [decision register](../architecture/decision-register.md).

**Date:** 2026-10-14 (product defaults updated 2026-10-15)  
**Status:** Jake product defaults decided (US-only invite beta + A-05 retention); Freya and counsel/vendor gates remain. Privacy points were reviewed by Freya on 2026-10-14 (see “Privacy confirmations”). Legal points are marked **Counsel** and need legal review; not legal advice.
**Register entry:** [A-08](../architecture/decision-register.md) ("Needed before the first production vertical slice")  
**Related:** [A-04 backend memo](A-04-backend.md) (recommends Supabase + Mux)

## Context and constraints

| Constraint | Source |
|---|---|
| Set operating region, residency needs, video retention/backup, storage cost envelope, and scale; these constrain provider choice | Register A-08 |
| A-05 retention default is approved but gated on A-08 and legal review (COPPA/GDPR, child-data ownership, backup retention) | Register A-05; PRD §16 item 8 |
| Erasure deletes media everywhere: thumbnails, playback versions, CDN and offline copies; after an owning-Reader delete or a last unlink, the Story is hidden right away, restorable for 30 days, and the server sweep begins the purge at day 30 (rows, Storage prefix, Mux assets by passthrough; Jake, 2026-10-16); formal erasure requests follow the same timeline (for a Parent's request: only their own Bookshelf link is removed unless it is the last link, or unless it concerns their own child appearing in the Story, which erases everywhere without Reader restore; the child exception is pending counsel); restores reapply later deletions | Register A-05 |
| A child has no account; the Parent's account/device is used for child viewing | Register, "Decisions already reflected in the product baseline"; PRD §4 "Child" |
| Parent account deletion removes their Library, Bookshelves, child data, and their own Bookshelf links; Stories linked elsewhere stay, and Stories left with no links follow the 30-day timeline (Jake, 2026-10-16) | Register A-05 |
| Private media, no public permanent URLs; playback only after authorization | Platform rec, "A suitable initial architecture boundary" item 4 |
| Unfinished uploads expire on a schedule set with A-06 | Register A-05; A-06 |
| No real family media in testing | Spike checklist, "Privacy rules for the spike" |

## Recommended default

**Single US region for launch (one US region for the Supabase project and US storage for Mux media (Mux processes in the US; confirm the storage region and subprocessors in writing)), no residency guarantees beyond that, encrypted daily database backups retained at most 30 days, and video originals plus renditions kept for the life of the Story with no separate media backup. Encryption in transit (TLS 1.2+) and at rest (provider AES-256) for the database, media, and backups; backups stay in the same US jurisdiction; media only through short-lived signed playback URLs.**

- **Region:** US, US-first invite-only beta. EU/UK families are not targeted at launch. If any are invited, the app needs US-hosting transfer terms (DPF/SCCs + UK addendum), a GDPR notice, and likely a DPIA (Counsel). An EU region is only needed if the EU becomes a target market.
- **Account holder for child data:** the Parent is the account holder and controls the child's name, avatar, and Bookshelf; the child has no account (baseline). The proposed default is verifiable parental consent from the Parent when they create a Bookshelf, before any Story is added. The consent method, notice, withdrawal, and erasure flow require counsel review before implementation or real family media. A Story showing a child is both the Reader's and the child's data; the owning Reader can delete it everywhere, and the Parent can remove it from their own Bookshelves, and once no Bookshelf links remain the last unlink starts the 30-day window, with the server sweep beginning the purge at day 30 (Jake, 2026-10-16); a Parent's formal erasure request removes the Story only from their own Bookshelf, except a request about their own child appearing in it, which erases it everywhere (pending counsel confirmation; Jake, 2026-10-16) (Counsel: COPPA applicability, consent method, and state biometric laws; we never do face or voice recognition).
- **Backups:** encrypted database backups expire within 30 days. Deleted Stories are hidden right away, restorable for 30 days, and the server sweep begins the purge at day 30; backup copies are access-restricted, never used except for disaster recovery, and age out by day 30 (Counsel: confirm that ageing out is acceptable under GDPR and CCPA), alongside the A-05 timeline (purge begins at day 30). Restores reapply a deletion log (A-05).
- **Media:** the video service's asset is the only media copy; deleting it removes renditions and thumbnails; signed playback URLs are short-lived so CDN copies expire. Deleted-asset and backup retention at Mux and Supabase must be confirmed in writing as ≤30 days; record any gap before real family data. No Mux Data viewer SDK, or IDs only (no titles or names). Offline copies on family phones are deleted on next sync (A-05).
- **Unfinished uploads (cloud target):** expire 7 days after the last chunk received, on the server and vendor (Mux direct-upload timeout set to 7 days); never transcode or put them on a CDN. This is not current behavior because the app is local-only. The device keeps the Reader's own ordinary draft for 14 days (A-06 memo, draft PR #32 for #11).
- **Scale envelope:** plan for a beta of tens of households; revisit at real usage.

## Alternatives

1. **EU region (or EU + US split) from day one.** Simplifies GDPR residency questions for EU families; adds operational cost and may limit vendors; split regions complicate shared Bookshelves across countries.
2. **Self-managed storage with longer backups (e.g. object storage with versioning and 90-day backups).** Stronger disaster recovery; conflicts with the A-05 day-30 purge unless backups are purged or crypto-shredded, and conflicts with the A-04 default.

## Processors and terms

Before real family data: a DPA with each processor (Supabase, Mux, email provider, push provider, error monitoring, and Google Gemini) and a subprocessor list with region and deletion window. No ad or analytics SDKs on media or child screens. Logs and error reports carry IDs only, never media URLs, file names, or people's names.

**Exception accepted by Jake on 2026-12-06:** Google Gemini may be used for Personal Story Prompt Spark. Paid Gemini terms allow transient storage in any country. That conflicts with the US-only default in this memo. Jake accepted the terms risk and asked to keep Gemini. The function sends only the chosen theme and an optional topic word, sets `store: false` on the interaction, and does not send names, ages, photos, or account ids. `store: false` does not by itself promise that Google keeps nothing: safety checks may retain the topic briefly. Parents should not type names. The function stays unavailable unless `GEMINI_PAID_TIER` is exactly `true`, so a free-tier key cannot run it silently. Real family media remains gated on the other A-08 checks.

## Cost and free-tier cross-check (2026-10-15)

The detailed comparison is in [backend-pricing.md](backend-pricing.md). Supabase Free is $0 with 50,000 MAU, 500 MB database, 1 GB file storage, and 5 GB egress, but projects pause after one week inactive. The comparison does not establish that Supabase Free meets the proposed encrypted daily backup, 30-day retention, or restore requirements; confirm the exact plan behavior before real family data.

Mux Free has a 10 stored-asset cap and 100,000 delivery minutes per month; basic encoding is free. A 50-video pilot exceeds the asset cap. The pricing note estimates 250 stored minutes at $0.60, covered by the $20 monthly PAYG credit, but PAYG requires a card. Delivery beyond 100,000 minutes is $0.0008/minute for the first 500,000. These are planning figures, not approval for paid usage. See the linked pricing note and the cloud milestone in [the roadmap](../plan/roadmap.md).

## What it unblocks

- Lifts the legal gate on A-05 once Freya and legal confirm, so deletion can be built.
- Confirms A-04 provider regions and backup settings.
- Production deployment and P-06 backup/restore ownership.

## Privacy confirmations (Freya, 2026-10-14)

1. **Region:** US only for the invite-only US beta. Invited EU/UK families stay on US hosting with transfer terms (DPF or SCCs plus UK addendum), a GDPR-ready notice, and probably a DPIA. Add an EU region only if the EU becomes a target market.
2. **Account holder and consent:** the Parent is the account holder and contact for the child's name, avatar, and Bookshelf. Treat COPPA as applying; get verifiable parental consent when the Parent creates the Bookshelf, before any Reader can add Stories.
3. **Whose data:** a Reader's recording of a child is both the Reader's (face, voice) and the child's. The owning Reader can delete the Story in the app (or via A-05 "Also delete my Stories"): soft delete: hidden right away, restorable for 30 days, and the server sweep begins the purge at day 30 (rows, Storage, and Mux assets). The Parent can remove it from their own Bookshelf at any time, which ends that child's access; once a Story has no Bookshelf links left it follows the same timeline (purge begins at day 30), and the owning Reader can restore it until day 30 (Jake, 2026-10-16). A Parent's formal erasure request is limited to their own Bookshelf, except a request about their own child appearing in the Story, which erases it everywhere (**pending counsel confirmation**). Neither needs the other's consent, and neither can affect another family's Bookshelf. Rule: no face or voice recognition, ever, without a new decision.
4. **Backups:** ageing out within 30 days is acceptable if deleted Stories are hidden right away and purged from day 30 by the server sweep, restores reapply the deletion log before going live, and backups are encrypted, access-restricted, and used only for disaster recovery.
5. **Vendor deletion windows:** unknown until confirmed in writing. Mux's public DPA gives 30 days to confirm deletion of account data at termination and excludes archived backups; no per-asset backup window is stated. Mux Data keeps pseudonymized views up to 100 days. Supabase backup retention depends on plan and point-in-time recovery. Require ≤30 days (≤35 at most) from each vendor or record the gap.
6. **DPAs:** sign one with every processor before real family data (see "Processors and terms"). US-only users need no transfer terms; EU/UK users need DPF/SCCs.
7. **Unfinished uploads:** 7 days on the server from the last chunk received, matching the A-06 memo (draft PR #32). The device keeps the Reader's copy for 14 days (day-7 reminder plus 3-day expiry warning, decided by Jake, 2026-10-15); a retry starts a fresh upload session with the same submission ID. Mux direct-upload timeout set to 7 days.

## Questions for counsel

1. COPPA applicability (directed to children, or actual knowledge of under-13 data) and which consent method counts as verifiable.
2. Joint Reader/child data, and whether face/voice video counts as biometric under state laws (Illinois BIPA, Texas, Washington) when no templates are extracted.
3. Whether backups ageing out within 30 days is acceptable under GDPR/UK GDPR and CCPA/CPRA.
4. Whether a vendor backup window longer than 30 days is acceptable.
5. Whether a few EU/UK beta families need an EU/UK representative or a DPIA before beta.
6. Minimum DPA terms, and COPPA requirements for third-party operators.

**Jake: approved 2026-10-15 (relayed by Zidane)** — single US region, 30-day backup expiry, and single-copy media at the video service. Freya sign-off, counsel review, and written vendor deletion/backup windows remain gates.
