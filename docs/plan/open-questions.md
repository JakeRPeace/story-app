# Open questions

The roadmap resolves choices supported by the PRD, Jake's decisions, the A-06/A-08 records, and Freya's answers. Jake's 2026-10-15 answers (Zidane relayed) closed P-02, A-08 product defaults, P-05, A-07, P-06, and the #39 listener-note question; A-06 local draft expiry was decided the same day (see [decisions](decisions.md#a-06-draft-expiry-behavior-spec)). Outside approvals and vendor evidence remain gates in [progress](progress.md).

## For Jake

No blocking items. Resolved 2026-10-16 (Jake, relayed by Zidane): a Story creator can delete the Story (soft delete, 30-day undo, full purge); a Parent who did not create it removes only the link on their Bookshelf; a Story's last unlink starts the same hosted purge. Recently Deleted is built in PR #79, per Freya’s design, and lists creator-deleted Stories; the Parent who removes a last link restores it inline on the Story page during the window, and that deletion is not listed (last-link removals are restored only by the removing Parent inline; this supersedes the 2026-10-16 owning-Reader restore) (Jake, 2026-11-01, relayed by Cid). Also resolved 2026-10-16 (Jake, relayed by Zidane): a Parent's formal erasure request removes the Story only from their own Bookshelf, except a request about their own child appearing in it, which erases it everywhere (**pending counsel confirmation**, not a Jake question).

**Non-blocking confirmation for Jake:** if the Reader is no longer active on any of the Story's former Bookshelves, Restore keeps it in their own Stories as “Not on a Bookshelf”, exempt from the no-link purge (Assumption (logged)). Confirm or narrow. Resolved 2026-10-15 (Jake, relayed by Zidane): Story title editing at any time by the owning Reader; email invites with 7-day expiry, in-app-only Parent notifications, and removed-Reader access are decided.


**Deferred with triggers (not blocking):**

- **Recording limits** (30 min / 720p / 4 Mbps since 2026-12-03, was 10 Mbps): revisit when measured on a physical phone (Roadmap 8).
- **Paid Mux usage:** revisit when testing nears the free 10-video limit.

## Housekeeping for Jake

Not open questions; Cid will raise these with Jake.

- Issues #8, #9, #10 and #13 are still open although their decisions are recorded in the [register](../architecture/decision-register.md). Close them?
