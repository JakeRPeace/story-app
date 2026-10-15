# Pre-implementation decision register

Use this list to distinguish decisions needed for the first production slice from decisions that can wait until the related feature. Statuses describe the current project conversation, not an approval to implement a vendor or policy.

**Last reviewed:** 2026-10-14  
**Companion:** [Platform and architecture recommendation](platform-recommendation.md)  
**PoC scope (2026-10-14, Jake):** Family Story is a free, local-only proof of concept; everything is stored on the device, with no cloud services or costs.  
**Product baseline:** [MVP product requirements](../product-requirements.md)

## Needed before the first production vertical slice

| ID | Decision | Status and proposed default | Needed by |
|---|---|---|---|
| A-01 | Client framework and language | **Agreed as provisional direction.** React Native + Expo + TypeScript. Prove camera, durable draft, interrupted upload, retry, and idempotent submission on iOS and Android before committing to the full recorder. | Expo app scaffold and recorder spike |
| A-02 | Target platform boundary | **Decided 2026-10-14 (Jake) (#9).** Web playback is in the first release. Mobile apps remain the priority and target iOS and Android; the web surface is for watching/listening, not recording. | First app scope and API contract |
| A-03 | Account and authorization model | **Decided 2026-10-14 (Jake) (#10).** The first release uses email magic-link sign-in. Apple and Google sign-in come later, so authentication must stay extensible to add them without reworking accounts. Server-side access must follow each person's Parent/Reader membership on each Bookshelf. Backend choice remains open under A-04. Still open from #10 (web auth): how one person signs in and moves between mobile and web, and how private web playback is authorized (no public, permanent media URLs). | Authentication and backend contract |
| A-04 | Backend shape and ownership | **Decided 2026-10-14 (Jake): local-only for the proof of concept.** Family Story is a free, local-only proof of concept: everything is stored on the device, with no cloud services or costs. Storage stays behind the StoryRepository seam; Supabase + Mux is the planned swap if it ever launches (see [A-04 memo](../decisions/A-04-backend.md)). Original question, for a launch: choose managed backend/BaaS versus a custom API, and identify which service owns accounts, access checks, relational data, and notifications. Preserve an API boundary so the mobile and web clients share the same authorization rules. | First persistent data and service integration |
| A-05 | Story and account deletion/retention | **Approved 2026-10-14 (Jake) (#8); gated on legal review with A-08. Do not build on it yet.** Default: a deleting Reader's Stories stay attributed unless they choose "Also delete my Stories" (a formal erasure request); Readers can request erasure of a single Story via support; Parent account deletion removes their Library, Bookshelves, and child data; a Story on no Bookshelf is held for the recovery window, then deleted; user deletions get a 30-day recovery window, formal erasure completes within 30 days; erasure always deletes media (no relabel-as-anonymization), including thumbnails, playback versions, CDN and offline copies; restores reapply later deletions; unfinished uploads expire on a schedule set with A-06. Final timings depend on A-08 and legal advice (COPPA/GDPR, child-data ownership, backup retention). | Data model and privacy policy |
| A-06 | Recording and upload recovery contract | **Partly decided 2026-10-14 (Jake).** On-device parts of the [A-06 memo](../decisions/A-06-recording-upload-recovery.md) apply to the local-only proof of concept; upload parts are deferred until a launch. Original scope: set maximum duration/file size/quality, acceptable local retention, what “safe after interruption” promises, and what happens after force-quit or device storage loss. Run a real-device proof before choosing upload implementation. | Recorder and upload architecture |
| A-07 | Supported devices, browsers, and accessibility baseline | **Partly decided 2026-10-14 (Jake) (#13).** First release supports phones only; no iPad/tablet layout. Still open: minimum iOS/Android versions, web browsers, playback formats, text scaling, keyboard and screen-reader expectations, and whether captions are required for the MVP. Include older or less technical family members in usability validation. | Dependency choices and release QA |
| A-08 | Privacy and operating constraints | **Deferred 2026-10-14 (Jake) until a launch.** Not needed while the app is a local-only proof of concept (see [A-08 memo](../decisions/A-08-region-residency-storage.md)). For a launch: set initial operating region, data residency needs if any, video retention/backup expectations, storage cost envelope, and expected household/Story scale. These constrain cloud and media-provider choice. | Provider selection and production deployment |

## Can be decided before the related feature

| ID | Decision | Current status / proposed default | Needed by |
|---|---|---|---|
| P-01 | Invitation delivery and expiry | **Open.** Choose email, SMS, or both; token expiry; resend/cancel behavior; and how invite acceptance matches the invited contact to an account. | Reader invitations |
| P-02 | Public-domain book source and territory | **Open.** Select a rights-cleared metadata/cover source and supported territory before presenting book search results. Manual entries must use the same eligibility rule. | Book catalog/search |
| P-03 | Notifications | **Partly specified.** PRD requires an in-app Reader success confirmation and a Parent notification on a new Story. Decide whether Parent notification is push, email, in-app, or a staged combination, with user controls. | Notification implementation |
| P-04 | Manual book and personal-story visuals | **Open.** Define fallback card art for missing book covers and personal stories. | Story card polish |
| P-05 | Story deletion safeguards and copy | **Open.** Define exact Parent confirmation and whether there is a recovery window. Keep global deletion distinct from removing a Story's access on one Bookshelf. | Parent Story management |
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

React Native + Expo + TypeScript is the agreed provisional client direction, subject to the media-reliability proof of concept. A-02, A-03, and A-07 are decided and A-05 is approved but legal-gated; the next architecture discussion should settle A-04, A-06, and A-08 (see the memos in `docs/decisions/`) at the level needed for a safe vertical slice; the other product questions can remain open until their feature is planned. The recommended first user-facing surface is Bookshelf → Story Player on mobile and web, paired with a small native recording/draft-recovery spike.
