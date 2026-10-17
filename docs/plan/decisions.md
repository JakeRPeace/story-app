# Decisions

This is a dated index. The [decision register](../architecture/decision-register.md) is the status source for architecture and product questions; follow each memo for rationale and consequences.

| Date | Decision | Status |
|---|---|---|
| 2026-09-24 | **A-01 — Client:** React Native, Expo, and TypeScript remain the client direction, subject to device validation. See the [platform recommendation](../architecture/platform-recommendation.md). | In use; reliability validation remains |
| 2026-10-14 | **A-02 — Platform:** web playback is in the first release; web is for watching, not recording. | Decided by Jake |
| 2026-10-14 / 2026-10-15 | **A-03 — Auth:** first-release sign-in uses email magic links; Apple and Google can follow. Parent/Reader access is contextual to each Bookshelf. Same Supabase account on mobile/web, requesting-client callback, wrong-client/account handling, and safe route fallback are **Assumption (logged)** pending redirect validation. | Auth model decided; callback assumptions logged |
| 2026-10-14 | **A-04 — Backend history:** Jake set the current proof of concept to free and local-only (Jake, 2026-10-14, relayed by Zidane). On 2026-10-15 (Jake, 2026-10-15, relayed by Zidane), Supabase + Mux became the next milestone after navigation, UI, and draft status/review playback, superseding local-only as the next step. The current app remains local until that work is built. See the [A-04 memo](../decisions/A-04-backend.md). | Current app local; next milestone decided |
| 2026-10-14 | **A-05 — Deletion and retention:** Jake approved the proposed policy, gated on legal review with A-08. See the [decision register](../architecture/decision-register.md). | Approved default; legal gate remains |
| 2026-10-14 | **A-06 — Recording recovery:** Partly decided (Jake, 2026-10-14, relayed by Zidane): on-device parts in scope, upload parts deferred to the cloud milestone; specific values (14-day draft, 7-day server expiry, etc.) are recommendations, not yet approved. See the [A-06 memo](../decisions/A-06-recording-upload-recovery.md). | Superseded for local draft expiry by the 2026-10-15 row below |
| 2026-10-15 | **A-06 — Draft expiry (Jake, 2026-10-15, relayed by Zidane):** Unsent drafts, including recorded ones, expire 14 days after creation; the app first shows a “this draft expires in 3 days” warning; restored/recovered drafts never auto-expire; the pending take and drafts touched in the last 10 minutes are protected from expiry. See the [behavior spec](#a-06-draft-expiry-behavior-spec). The day-7 “Story waiting” reminder is kept alongside the 3-day warning (Jake, 2026-10-15). Upload values (7-day server expiry, etc.) remain recommendations. | Decided by Jake |
| 2026-10-14 / 2026-10-15 | **A-07 — Support:** phones only (no iPad/tablet). Completed 2026-10-15 (Jake, relayed by Zidane): iOS 17+, Android 10+, current Chrome/Safari/Firefox; system text scaling and screen-reader labels; no captions in v1. | Decided by Jake |
| 2026-10-14 / 2026-10-15 | **A-08 — Privacy and operations:** Jake approved the US-only invite beta with A-05 retention rules (Jake, 2026-10-15, relayed by Zidane), gated on Freya and counsel sign-off. Mux's 10-asset free cap is fine for testing; paid usage is deferred until testing nears 10 videos (Jake, 2026-10-15). Still a prerequisite for real family media: Freya sign-off, counsel, processor terms, and written vendor deletion/backup windows. See the [A-08 memo](../decisions/A-08-region-residency-storage.md). | Jake product defaults decided; Freya/counsel gates remain |
| 2026-10-07 | **P-07 — Terms:** use Your Library, Bookshelf, Story, Reader, Parent, and Book. “Library” means the collection of Bookshelves, never one Bookshelf. | Decided by Jake |
| 2026-10-07 | **Orientation and examples:** support portrait and landscape; landscape is a recommendation, never a requirement. PRD examples Bitsy and Jack are invented. Use synthetic fixture names such as Test Child A. | Decided by Jake |
| 2026-10-15 | **Design direction:** Jake selected option A, “Watercolor Garden.” Use its cream paper, soft sage/blush washes, original painted garden details, Cormorant Garamond headings, and Lora body type. Follow PRD copy; do not copy the mockup's sample names or depict protected characters. See [design language](../design/design-language.md), [design tokens](../design/design-tokens.json), and the [Bookshelf](assets/watercolor-garden/bookshelf.png) and [Record](assets/watercolor-garden/record.png) mockups ([README](assets/watercolor-garden/README.md), [SPEC](assets/watercolor-garden/SPEC.md)). | Decided by Jake |
| 2026-10-15 | **P-02 — Public-domain catalog:** Open Library, US only, with manual entry as the fallback (Jake, 2026-10-15, relayed by Zidane). Search and manual entry share the same US public-domain eligibility rule. | Decided by Jake |
| 2026-10-15 | **P-05 — Story deletion UI:** confirm screen that names the Story, then 30-day Undo through Recently Deleted (Jake, 2026-10-15, relayed by Zidane). Keeps A-05 immediate access removal and the 30-day recovery/erasure window. | Decided by Jake |
| 2026-10-16 | **P-05/A-05 — Story deletion and removal (Jake, 2026-10-16, relayed by Zidane; corrected the same day):** **Delete Story (owning Reader only):** a soft delete. The Story is hidden everywhere right away and can be restored from Recently Deleted for 30 days; at day 30 the server sweep begins purging database rows; every Storage object under the Story prefix, including orphaned unpublished segments and objects not listed in media_paths; and Mux assets found by passthrough (the Story ID), including assets never recorded in the database. **Remove from this Bookshelf (Parent):** unlinks only that Bookshelf's story_bookshelves row; it never affects other Bookshelves or families. Jake prefers an undo for this if cheap to build. **Last link:** when a Story's last Bookshelf link is removed, it enters the same 30-day purge; the owning Reader can restore it until day 30 (Jake, 2026-10-16). Removed Readers and other families can do neither. The A-05/A-08 legal gate still applies to real family data. | Decided by Jake |
| 2026-10-16 | **A-05/A-08/P-05 — Parent erasure scope and last-link restore (Jake, 2026-10-16, relayed by Zidane):** **Parent formal erasure (Jake, 2026-10-16, relayed by Zidane):** a Parent's formal erasure request removes the Story only from their own Bookshelf. Exception, **pending counsel confirmation**: a request about the Parent's own child appearing in the Story erases it everywhere (hidden on every Bookshelf right away, purge begins at day 30; the owning Reader cannot restore it). **Last-link restore (Jake, 2026-10-16, relayed by Zidane):** during the 30-day window after a Story's last Bookshelf link is removed, the owning Reader can restore it from Recently Deleted; after day 30 it is erased for good. | Decided by Jake; child-erasure exception pending counsel |
| 2026-10-15 | **P-06 — Operations:** Jake and Ali own operations. EAS for builds/releases, Supabase built-in backups, family email inbox for privacy requests (Jake, 2026-10-15, relayed by Zidane). | Decided by Jake |
| 2026-10-15 | **App icon:** Jake picked icon option 1 (book with blossoms) from the Codex v1 reference (`docs/plan/assets/v1.png`). Replace the current app icon and splash with it. | Decided by Jake |
| 2026-10-15 | **Listener notes (via #39):** optional Reader note to the listener is in product. #39 merged with the note; PRD requirement added. | Decided (assumption from #39 merge) |
| 2026-10-15 | **Story title (Jake, 2026-10-15, relayed by Zidane):** the Reader can give each Story an optional title, entered on the post-recording review screen where the listener note is added. See the [behavior spec](#story-title-behavior-spec) and Roadmap 14. | Decided by Jake; plan only |
| 2026-10-15 | **Story title editing (Jake, 2026-10-15, relayed by Zidane):** the owning Reader can edit the title at any time; a narrow exception to submitted-Story immutability. | Decided by Jake |
| 2026-10-16 | **Story title default and backups (Freya, 2026-10-16):** titles are stripped from local recovery backups, and a missing title shows **Untitled Story**. Garnet aligned the PRD default: Book title for a Book Reading, the prompt for a Personal Story, otherwise “Untitled Story” (replaces “[Reader name]'s Story”). Cap stays 60 characters, trimmed (code moves from 120 to 60 in #51). | Decided by Freya |
| 2026-10-17 | **P-09 — Recipient Bookshelves (Jake, 2026-10-17, relayed by Zidane):** the record flow decides which Bookshelf or Bookshelves a Story goes to. A multi-select picker appears at review, even when recording started from a specific Bookshelf; at least one Bookshelf is required. Picks are saved with the draft and restored on recovery. Linking happens only at publish; restore re-adding previous links is the one exception (Freya's #59 flag). Copy: “Which Bookshelves should this Story go to?” / “Choose at least one Bookshelf.” See PRD §9.11 and Roadmap 16. | Decided by Jake |
| 2026-10-15 | **Invites, notifications, removed Readers (Jake, 2026-10-15, relayed by Zidane):** email invitations expire after 7 days; Parents get in-app notifications only; removed Readers lose access, including to their own past Stories, until re-invited. | Decided by Jake |
| 2026-10-15 | **Deferred (Jake, 2026-10-15):** recording limits (30 min / 720p / 10 Mbps) until measured on a physical phone; paid Mux usage until testing nears the free 10-video limit. | Deferred with triggers |
| 2026-10-15 | **Cloud milestone (Jake, 2026-10-15, relayed by Zidane):** after navigation, UI, and draft status/review playback work, build Supabase email magic-link Auth and database plus Mux video on free tiers. Keep the local StoryRepository and AuthProvider implementations available behind their seams. A-08 and Freya's privacy sign-off gate use of family media in the cloud. | Decided by Jake; implementation not started |

## A-06 draft expiry behavior spec

Source: Jake, 2026-10-15 (relayed by Zidane). Copy is for Vivi to implement.

- **Expiry:** an unsent ordinary draft, including one with a recorded take, expires 14 days after it was created.
- **Never expires automatically:** restored/recovered drafts (only the Reader's explicit action removes them).
- **Protected from expiry:** the pending take, and any draft touched in the last 10 minutes.
- **Warning:** from 3 days before expiry, the draft card shows a non-destructive banner. Expiry only ever removes the draft's own accounted media through the existing tombstone path.

| State | Banner copy | Action |
|---|---|---|
| 3 days left | This draft expires in 3 days | **Keep working** (opens the draft) |
| 2 days left | This draft expires in 2 days | **Keep working** |
| 1 day left | This draft expires tomorrow | **Keep working** |

Optional subline under the banner: “Unsent drafts are removed after 14 days.”

- **Assumption (logged): editing does not reset the clock.** Existing docs and the PR #45 sweep count expiry from createdAt; “touched” (updatedAt) only feeds the 10-minute guard. Opening, editing, or re-recording does not restart the 14 days.
- **Assumption (logged): day counting.** “Days left” is whole days remaining, rounded up from elapsed hours since createdAt (3 days left from 264 hours); the banner shows on the next Bookshelf visit.
- **Day-7 reminder (decided by Jake, 2026-10-15):** keep the day-7 “You have a Story waiting to be added” reminder alongside the 3-day expiry warning, with its existing actions (Finish, Review, Discard, Dismiss). Dismissing the day-7 reminder never suppresses the 3-day expiry warning; once the 3-day warning applies, it replaces the day-7 reminder on that card. The 168-hour threshold and per-draft dismissal remain **Assumption (logged)**.
- The warning is shown only to the Reader who owns the draft, never to Parents.

## Story title behavior spec

Source: Jake, 2026-10-15 (relayed by Zidane). Full copy in [PRD §9.14](../design/product-requirements.md).

- Field on the review screen next to the listener note. Label **Story title (optional)**, placeholder **Give your Story a name**.
- Max 60 characters, trimmed; empty means no title.
- **Default (Freya, 2026-10-16):** with no title, a Book Reading shows the Book title; a Personal Story shows its prompt; otherwise **Untitled Story**. Display-only, never stored.
- **Assumption (logged):** a §9.10 Personal Story title prefills the field.
- **Editing (Jake, 2026-10-15, relayed by Zidane):** the owning Reader can edit the title at any time, including after submission. Narrow exception to Roadmap 12's “submitted Stories can't be edited,” which otherwise still applies.
- **Assumption (logged):** after submission, edit from **Edit title** in the Story's menu on the card and in the Player.
- Privacy: titles are treated like notes. Logs, error reports, and Mux metadata carry IDs only, never the title (Freya's rule). Titles are stripped from local recovery backups (Freya, 2026-10-16), so a draft or Story restored from a backup has no title and shows the default.

## Assumptions logged for implementation

These are working assumptions, not new Jake decisions. Each has a dated row in the team assumptions log (outside the repo) and can be revised there.

- **Assumption (logged): Recipient picker details (P-09).** The starting Bookshelf is preselected; a general entry preselects nothing; a single eligible Bookshelf is still shown in the picker, preselected; Parents may pick their own children's Bookshelves; one notification per distinct owning Parent per submission; multi-pick upload copy “Your Story is on [N] Bookshelves! ❤️”; picks for Bookshelves the Reader lost access to are dropped at recovery/publish; add action reads “Add to [child]'s Bookshelf” or “Add to [N] Bookshelves”.

- **Assumption (logged): Parent removal undo.** Jake prefers an undo if cheap (2026-10-16). Implement as an **Undo** action shown right after removal that restores the same story_bookshelves row; if it was the Story's last link, Undo also cancels the pending purge. No separate Recently Removed list. Once that Undo is gone, the owning Reader can still restore a last-link Story from Recently Deleted until day 30 (Jake, 2026-10-16).
- **Assumption (logged): Parent action copy.** The Parent action reads **Remove from this Bookshelf**, never “Delete”; confirm “Remove this Story from [child]'s Bookshelf?” with “It stays on any other Bookshelf it's on.” and actions **Cancel** / **Remove**.
- **Assumption (logged): Restore.** Only the owning Reader can restore a deleted Story from Recently Deleted; restore brings back its Bookshelf links, title, and note.
- **Assumption (logged): Last-link Stories in Recently Deleted.** In Recently Deleted the Reader sees such a Story as “Removed from [child]'s Bookshelf” with “Erased in [N] days” and **Restore**; Restore puts it back on the Bookshelf(s) it was last on where the Reader is still an active Reader. If none remain, Restore still works: the Story returns to the Reader's own Stories marked “Not on a Bookshelf”, kept until the Reader deletes it, and is not swept by the no-link purge. A Story the Reader deleted shows “Deleted” with the same countdown. “Erased in [N] days” counts down to day 30, when the restore window ends and the server sweep begins the purge. A child-erasure (counsel-pending exception) is not listed (**Assumption (logged)**).

- **Assumption (logged): Design and accessibility.** Watercolor Garden is light-only in v1; body text meets WCAG 2.2 AA contrast, system font scaling is respected, touch targets remain at least 44 pt, and landscape uses a single scrollable column.
- **Assumption (logged): Reader empty state.** “A Story from you would make this Bookshelf even more special. ❤️” with “Record a Story.”
- **Assumption (logged): Unavailable navigation IDs.** Unknown Bookshelf and Story IDs show explicit unavailable copy and return actions; they never resolve to a default fixture.
- **Assumption (logged): Watercolor fallback art.** Missing book covers use an original watercolor tile with a large initial and “Book” badge; Personal Stories use a heart and “Personal Story” badge.
- **Assumption (logged): A-06 target behavior.** Local 14-day expiry, the 3-day warning, and the day-7 reminder are decided (Jake, 2026-10-15). Use the memo's proposed duration, segment, retry, and server-purge values as roadmap targets, subject to physical-device validation and later review.
- **Assumption (logged): Cloud Auth and web session.** Use one Supabase account on mobile/web, return the magic-link session to the requesting client, and use the exact strings in the cloud roadmap item for success, expiry, access-denied, and network errors until copy review.
- **Assumption (logged): Cloud Story attribution.** Keep a stable Reader ID and display-name snapshot on each submitted Story so attribution survives account deletion.
- **Deferred (Jake, 2026-10-15): Paid Mux.** Stay within the 10 stored-asset Free-plan limit; revisit paid (PAYG) usage when testing nears 10 videos.
- **Assumption (logged): Provider fallback.** Keep local providers selectable behind the seams, but never switch to local fixture data after a cloud auth, permission, or network failure.
- **Decided (Jake, 2026-10-15): Invitations.** Email invitations with seven-day expiry. Token details remain **Assumption (logged)**: resend issues a new token and invalidates the old one, cancellation invalidates pending tokens, and acceptance requires the invited email account.
- **Decided (Jake, 2026-10-15): Parent notifications.** In-app only for MVP; the notification center with mark-read and tap-through to the submitted Story; no push or email. Mark-read and tap-through follow the PRD §12 requirement.
- **Assumption (logged): Magic-link edge cases.** Reject a callback opened on a different client, require confirmation before replacing a different signed-in account, accept only allow-listed callback URLs, and fall back to Your Library for an unsafe return route.
- **Decided (Jake, 2026-10-15): Removed Readers.** Removal blocks access to all Stories on that Bookshelf; re-invitation restores access to the Reader's own previously submitted Stories there.
- **Assumption (logged): Local media protection.** The current app uses app-private storage and no app-level encryption; rely on platform-managed file protection only as a working assumption until verified on physical devices.
- **Deferred (Jake, 2026-10-15): Recording limits.** 30 minutes / 720p / 10 Mbps stay working values (75 MB/min planning estimate) until measured on a physical phone (Roadmap 8).
- **Assumption (logged): Day-7 reminder details.** Keeping the reminder was decided by Jake on 2026-10-15; eligibility begins at 168 hours after ordinary draft creation; dismissing is saved per draft and does not recur. Recovered/restored drafts are excluded.
- **Assumption (logged): Listener notes are in product.** An optional Reader note to the listener (max 280 characters) may be added at draft review; it appears when watching the Story. Cited by merged [PR #39](https://github.com/ali-peace/story-app/pull/39); see the PRD.

See the [roadmap](roadmap.md), [progress tracker](progress.md), and [open questions](open-questions.md).
