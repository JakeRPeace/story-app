# Pre-implementation decision register

Use this list to distinguish decisions needed for the first production slice from decisions that can wait until the related feature. Statuses describe the current project conversation, not an approval to implement a vendor or policy.

**Last reviewed:** 2026-10-15
**Companion:** [Platform and architecture recommendation](platform-recommendation.md)  
**Current implementation (2026-10-15, master 32ef462 / PR #38):** the checked-in app is still local-only, with fixture Bookshelf, recording, and Story routes. **Next milestone (Jake, 2026-10-15):** Supabase email magic-link Auth and database plus Mux video on free tiers, after the navigation, UI, and draft status/review playback work; local providers remain available behind their seams.
**Product baseline:** [MVP product requirements](../design/product-requirements.md)

## Needed before the first production vertical slice

| ID | Decision | Status and proposed default | Needed by |
|---|---|---|---|
| A-01 | Client framework and language | **Agreed as provisional direction.** React Native + Expo + TypeScript. Prove camera, durable draft, interrupted upload, retry, and idempotent submission on iOS and Android before committing to the full recorder. | Expo app scaffold and recorder spike |
| A-02 | Target platform boundary | **Decided 2026-10-14 (Jake) (#9).** Web playback is in the first release. Mobile apps remain the priority and target iOS and Android; the web surface is for watching/listening, not recording. | First app scope and API contract |
| A-03 | Account and authorization model | **Decided 2026-10-14 (Jake) (#10).** The first release uses email magic-link sign-in. Apple and Google sign-in come later, so authentication must stay extensible to add them without reworking accounts. Server-side access must follow each person's Parent/Reader membership on each Bookshelf. **Implementation assumption logged 2026-10-15:** use the same Supabase account on mobile and web; the magic-link callback establishes a session on the requesting client and returns to its requested route. Private web playback uses a short-lived server-issued Mux token after a membership check. Validate redirects before beta. | Authentication and backend contract |
| A-04 | Backend shape and ownership | **Decided for the next milestone (Jake, 2026-10-15, relayed by Zidane):** Supabase email magic-link Auth and relational data plus Mux video on free tiers are the next milestone after navigation, UI, and draft status/review playback. This supersedes local-only as the next step; the current app remains local-only until implementation. Keep the local StoryRepository and AuthProvider implementations available behind their seams. Use server-enforced authorization and private, short-lived media access (see [A-04 memo](../decisions/A-04-backend.md)). | Supabase + Mux milestone; no family media before A-08/privacy gates |
| A-05 | Story and account deletion/retention | **Approved 2026-10-14 (Jake) (#8); gated on legal review with A-08. Do not build on it yet.** Default: a deleting Reader's Stories stay attributed unless they choose "Also delete my Stories" (a formal erasure request); Readers can request erasure of a single Story via support; Parent account deletion removes their Library, Bookshelves, and child data; a Story on no Bookshelf is held for the recovery window, then deleted; user deletions get a 30-day recovery window, formal erasure completes within 30 days; erasure always deletes media (no relabel-as-anonymization), including thumbnails, playback versions, CDN and offline copies; restores reapply later deletions; unfinished uploads expire on a schedule set with A-06. Final timings depend on A-08 and legal advice (COPPA/GDPR, child-data ownership, backup retention). | Data model and privacy policy |
| A-06 | Recording and upload recovery contract | **Partly decided (Jake, 2026-10-14, relayed by Zidane):** on-device parts in scope, upload parts deferred to the cloud milestone; specific values (14-day draft, 7-day server expiry, etc.) are recommendations, not yet approved. See the [A-06 memo](../decisions/A-06-recording-upload-recovery.md). Preserve the local draft until server finalization and never promise recovery before media is durable. | Recorder, upload, and recovery work |
| A-07 | Supported devices, browsers, and accessibility baseline | **Partly decided 2026-10-14 (Jake) (#13).** First release supports phones only; no iPad/tablet layout. Still open: minimum iOS/Android versions, web browsers, playback formats, text scaling, keyboard and screen-reader expectations, and whether captions are required for the MVP. Include older or less technical family members in usability validation. | Dependency choices and release QA |
| A-08 | Privacy and operating constraints | **Not decided.** Since the cloud milestone (Jake, 2026-10-15, relayed by Zidane) it is no longer deferred until a launch; it is a prerequisite for the Supabase + Mux cloud milestone. Before real family media, approve region and retention, complete Freya privacy sign-off and required counsel review, obtain processor DPAs/subprocessor details and written vendor deletion/backup windows, and verify backup restore reapplies deletion tombstones. The free-tier cost/limit comparison is in [backend-pricing.md](../decisions/backend-pricing.md). The A-08 memo is a recommendation awaiting Jake, Freya and counsel. See [A-08 memo](../decisions/A-08-region-residency-storage.md). | Before cloud family-media use |

## Can be decided before the related feature

| ID | Decision | Current status / proposed default | Needed by |
|---|---|---|---|
| P-01 | Invitation delivery and expiry | **Assumption (logged) 2026-10-15:** email-only invitation, seven-day expiry; resend issues a new token, cancellation invalidates it, and acceptance requires the invited email account. See the PRD and roadmap. | Reader invitations |
| P-02 | Public-domain book source and territory | **Open.** Select a rights-cleared metadata/cover source and supported territory before presenting book search results. Manual entries must use the same eligibility rule. | Book catalog/search |
| P-03 | Notifications | **Assumption (logged) 2026-10-15:** use an in-app Parent notification center for MVP; mark-read and Story tap-through are supported, with no push/email channel. The Reader's submission confirmation remains in-app. | Notification implementation |
| P-04 | Manual book and personal-story visuals | **Assumption (logged) 2026-10-15:** for Watercolor Garden, use an original watercolor tile with a large initial and “Book” badge when a book cover is missing; use a heart and “Personal Story” badge for a Personal Story. Do not use video thumbnails. | Story card polish |
| P-05 | Story deletion safeguards and copy | **Partly decided.** A-05 sets immediate access removal and a 30-day recovery window, with formal erasure within 30 days. Define the exact Parent confirmation and recovery controls. Keep global deletion distinct from removing a Story's access on one Bookshelf. | Parent Story management |
| P-06 | Hosting, distribution, and release operations | **Open.** Choose web hosting, API/media environment, app-store release workflow, monitoring, and backup/restore responsibilities after the first architecture spike establishes constraints. | Beta and production releases |
| P-07 | Product terminology | **Decided 2026-10-07 (Jake).** Keep the six PRD terms: Your Library, Bookshelf, Story, Reader, Parent, and Book (PRD §5). "Library" always means Your Library, the collection of Bookshelves a person can access, and never a single Bookshelf. | All product copy |

## Decisions already reflected in the product baseline

- A child has no account in MVP; the Parent's account/device is used for child viewing.
- Roles are contextual to each Bookshelf; a person can be a Parent in one place and a Reader in another.
- A Reader sees only their own Stories on a Bookshelf; a Parent can see all Stories there.
- A Parent can make one Story available on more than one of their Bookshelves without duplicating the recording.
- MVP requires internet for playback and upload; offline viewing is future scope.
- The product does not support public feeds or public discovery.
- **Decided 2026-10-07 (Jake):** The app supports both portrait and landscape and is never locked to one orientation (PR #4). Landscape stays a recommendation for recording, never a requirement (PRD §3, §9).
- **Decided 2026-10-07 (Jake):** Bitsy and Jack in the PRD are invented example names, not real children, and stay as-is. Fixtures and tests use invented sample data only.

## Current recommendation and next discussion

React Native + Expo + TypeScript remains the client direction, subject to device validation. Jake selected Supabase Auth/database and Mux video as the next milestone on free tiers, after navigation, UI, and draft status/review playback. Keep local providers behind their seams. A-08 and Freya privacy sign-off are prerequisites before real family media; the Supabase Free backup/restore fit and Mux deletion windows need confirmation. A-05 remains legal-gated. Public-domain catalog and territory, global Story-delete confirmation, A-07 support, A-08 approval, and P-06 operations remain open for the related features. See the memos in docs/decisions/.
