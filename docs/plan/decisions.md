# Decisions

This is a dated index. The [decision register](../architecture/decision-register.md) is the status source for architecture and product questions; follow each memo for rationale and consequences.

| Date | Decision | Status |
|---|---|---|
| 2026-09-24 | **A-01 — Client:** React Native, Expo, and TypeScript remain the client direction, subject to device validation. See the [platform recommendation](../architecture/platform-recommendation.md). | In use; reliability validation remains |
| 2026-10-14 | **A-02 — Platform:** web playback is in the first release; web is for watching, not recording. | Decided by Jake |
| 2026-10-14 / 2026-10-15 | **A-03 — Auth:** first-release sign-in uses email magic links; Apple and Google can follow. Parent/Reader access is contextual to each Bookshelf. Same Supabase account on mobile/web, requesting-client callback, wrong-client/account handling, and safe route fallback are **Assumption (logged)** pending redirect validation. | Auth model decided; callback assumptions logged |
| 2026-10-14 | **A-04 — Backend history:** Jake set the current proof of concept to free and local-only (Jake, 2026-10-14, relayed by Zidane). On 2026-10-15 (Jake, 2026-10-15, relayed by Zidane), Supabase + Mux became the next milestone after navigation, UI, and draft status/review playback, superseding local-only as the next step. The current app remains local until that work is built. See the [A-04 memo](../decisions/A-04-backend.md). | Current app local; next milestone decided |
| 2026-10-14 | **A-05 — Deletion and retention:** Jake approved the proposed policy, gated on legal review with A-08. See the [decision register](../architecture/decision-register.md). | Approved default; legal gate remains |
| 2026-10-14 | **A-06 — Recording recovery:** Partly decided (Jake, 2026-10-14, relayed by Zidane): on-device parts in scope, upload parts deferred to the cloud milestone; specific values (14-day draft, 7-day server expiry, etc.) are recommendations, not yet approved. See the [A-06 memo](../decisions/A-06-recording-upload-recovery.md). | Scope and roadmap targets recorded |
| 2026-10-14 | **A-07 — Support:** first release supports phones, not iPad/tablet layouts. Browser, OS, and accessibility baselines remain open. | Partly decided |
| 2026-10-14 / 2026-10-15 | **A-08 — Privacy and operations:** not decided. Previously deferred until launch; now a prerequisite for the cloud milestone (Jake, 2026-10-15, relayed by Zidane); the memo is a recommendation awaiting Jake, Freya and counsel. Freya's privacy answers are recorded, while Jake approval, written vendor terms, and counsel items remain open. See the [A-08 memo](../decisions/A-08-region-residency-storage.md). | Prerequisite; not cleared for real family data |
| 2026-10-07 | **P-07 — Terms:** use Your Library, Bookshelf, Story, Reader, Parent, and Book. “Library” means the collection of Bookshelves, never one Bookshelf. | Decided by Jake |
| 2026-10-07 | **Orientation and examples:** support portrait and landscape; landscape is a recommendation, never a requirement. PRD examples Bitsy and Jack are invented. Use synthetic fixture names such as Test Child A. | Decided by Jake |
| 2026-10-15 | **Design direction:** Jake selected option A, “Watercolor Garden.” Use its cream paper, soft sage/blush washes, original painted garden details, Cormorant Garamond headings, and Lora body type. Follow PRD copy; do not copy the mockup's sample names or depict protected characters. See [design language](../design/design-language.md), [Bookshelf reference](assets/bookshelf.png), and [recording reference](assets/record.png). Sources: [README](assets/watercolor-garden/README.md), [SPEC](assets/watercolor-garden/SPEC.md), and the [Bookshelf](assets/watercolor-garden/bookshelf.png) and [Record](assets/watercolor-garden/record.png) mockups (fonts not copied: 2.6 MB of OFL Google Fonts with no licence texts bundled). | Decided by Jake |
| 2026-10-15 | **Cloud milestone (Jake, 2026-10-15, relayed by Zidane):** after navigation, UI, and draft status/review playback work, build Supabase email magic-link Auth and database plus Mux video on free tiers. Keep the local StoryRepository and AuthProvider implementations available behind their seams. A-08 and Freya's privacy sign-off gate use of family media in the cloud. | Decided by Jake; implementation not started |

## Assumptions logged for implementation

These are working assumptions, not new Jake decisions. Each has a dated row in the team assumptions log (outside the repo) and can be revised there.

- **Assumption (logged): Design and accessibility.** Watercolor Garden is light-only in v1; body text meets WCAG 2.2 AA contrast, system font scaling is respected, touch targets remain at least 44 pt, and landscape uses a single scrollable column.
- **Assumption (logged): Reader empty state.** “A Story from you would make this Bookshelf even more special. ❤️” with “Record a Story.”
- **Assumption (logged): Unavailable navigation IDs.** Unknown Bookshelf and Story IDs show explicit unavailable copy and return actions; they never resolve to a default fixture.
- **Assumption (logged): Watercolor fallback art.** Missing book covers use an original watercolor tile with a large initial and “Book” badge; Personal Stories use a heart and “Personal Story” badge.
- **Assumption (logged): A-06 target behavior.** Use the memo's proposed local expiry, reminder, duration, segment, retry, and server-purge values as roadmap targets, subject to physical-device validation and later review.
- **Assumption (logged): Cloud Auth and web session.** Use one Supabase account on mobile/web, return the magic-link session to the requesting client, and use the exact strings in the cloud roadmap item for success, expiry, access-denied, and network errors until copy review.
- **Assumption (logged): Cloud Story attribution.** Keep a stable Reader ID and display-name snapshot on each submitted Story so attribution survives account deletion.
- **Assumption (logged): Free-tier cap.** Keep the initial Mux proof within the 10 stored-asset Free-plan limit; do not add PAYG billing without a new approval.
- **Assumption (logged): Provider fallback.** Keep local providers selectable behind the seams, but never switch to local fixture data after a cloud auth, permission, or network failure.
- **Assumption (logged): Invitations.** Use email invitations with seven-day expiry; resend issues a new token and invalidates the old one, cancellation invalidates pending tokens, and acceptance requires the invited email account.
- **Assumption (logged): Parent notifications.** Use an in-app notification center for MVP, with mark-read and tap-through to the submitted Story; do not send push or email notifications.
- **Assumption (logged): Magic-link edge cases.** Reject a callback opened on a different client, require confirmation before replacing a different signed-in account, accept only allow-listed callback URLs, and fall back to Your Library for an unsafe return route.
- **Assumption (logged): Removed Readers.** Removal blocks access to all Stories on that Bookshelf; re-invitation restores access to the Reader's own previously submitted Stories there.
- **Assumption (logged): Local media protection.** The current app uses app-private storage and no app-level encryption; rely on platform-managed file protection only as a working assumption until verified on physical devices.
- **Assumption (logged): Recording bitrate.** Use the current requested 10 Mbps at 720p and its 75 MB/min video estimate for storage planning until physical-device output is measured.
- **Assumption (logged): Day-7 reminder.** Eligibility begins at 168 hours after ordinary draft creation; dismissing is saved per draft and does not recur. Recovered/restored drafts are excluded.
- **Listener notes:** listener notes are pending Jake's decision on #39: either add a PRD requirement or drop the note from #39 (see [open questions](open-questions.md)).

See the [roadmap](roadmap.md), [progress tracker](progress.md), and [open questions](open-questions.md).
