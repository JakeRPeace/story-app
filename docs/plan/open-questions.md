# Open questions

The roadmap resolves choices supported by the PRD, Jake's decisions, the A-06/A-08 records, and Freya's answers. Jake's 2026-10-15 answers (Zidane relayed) closed P-02, A-08 product defaults, P-05, A-07, P-06, and the #39 listener-note question; A-06 local draft expiry was decided the same day (see [decisions](decisions.md#a-06-draft-expiry-behavior-spec)). Outside approvals and vendor evidence remain gates in [progress](progress.md).

## For Jake

No blocking items. Resolved 2026-10-16 (Jake, relayed by Zidane): only the owning Reader deletes a Story (soft delete, 30-day undo, full purge); a Parent removes it from their own Bookshelf only; a Story's last unlink starts the same purge. Resolved 2026-10-15 (Jake, relayed by Zidane): Story title editing at any time by the owning Reader; email invites with 7-day expiry, in-app-only Parent notifications, and removed-Reader access are decided.

**Non-blocking follow-ups (2026-10-16 deletion policy):**

- **Parent formal erasure (Jake/counsel):** may a Parent's formal erasure request through support erase a Story everywhere, including other families' Bookshelves, or only unlink their own? In-app behavior is decided; this affects only the support path.
- **Last-link Stories:** after the Parent's Undo is gone, should the owning Reader be able to restore or relink a Story during its 30-day purge window? Working assumption: no, it is kept only for the purge.

**Deferred with triggers (not blocking):**

- **Recording limits** (30 min / 720p / 10 Mbps): revisit when measured on a physical phone (Roadmap 8).
- **Paid Mux usage:** revisit when testing nears the free 10-video limit.

## Housekeeping for Jake

Not open questions; Zidane will raise these with Jake.

- Issues #8, #9, #10 and #13 are still open although their decisions are recorded in the [register](../architecture/decision-register.md). Close them?
