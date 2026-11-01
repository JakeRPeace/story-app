# Web UI behavior row mapping

This is the final-suite map for the 131 rows in the read-only [behavior test spec](/workspace/story-app-docs/behavior-test-spec.md), in source order. Each row has exactly one of the six allowed statuses. Pass 1 implemented the first callback and library checks; Pass 2a adds the DB and invitation coverage listed below.

| Row | Spec category (from Web test) | Spec file | Test title(s) | Status | Notes |
| --- | --- | --- | --- | --- | --- |
| DB-01 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-01: hosted callback hides family details before acceptance | automated | Implemented in Pass 1. |
| DB-02 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-02: accepted Reader opens the invited Bookshelf | automated | Checks server acceptance, the ready message, and the opened Bookshelf. |
| DB-03 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-03: an unconfirmed invited email cannot accept | automated | Unconfirmed synthetic account is rejected; DB-02 covers the confirmed invitee. |
| DB-04 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-04: invitee confirms before declining and receives no Bookshelf access | automated | Also covers DB-26 and INV-10. |
| DB-05 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-05: expired invitation displays recovery instructions | automated | Implemented in Pass 1; the recovery button destination remains a Garnet question. |
| DB-06 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-06: active duplicate invitation shows the current server response | doc-conflict | Asserts the current active-duplicate response verbatim; PRD wording differs. |
| DB-07 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-07: legacy invitation cannot be resent | automated | Uses a synthetic legacy 409 response. |
| DB-08 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-08: invitation fragment is removed from the callback URL and history; DB-08: query token is ignored and stripped | automated | Both callback URL forms are checked. |
| DB-09 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-09: invitation token stays out of logs and unrelated requests | automated | The token appears only in the reader-invitations request body. |
| DB-10 | clock | e2e/callback.spec.ts | DB-10: pending invitation survives a new tab and reload, then expires after one hour | clock | Uses page.clock before navigation and a synthetic pending entry. |
| DB-11 | Playwright web (hosted mock) | e2e/session.spec.ts | DB-11: Supabase SIGNED_OUT clears a pending invitation started elsewhere | automated | Sends a synthetic SIGNED_OUT broadcast from another tab. |
| DB-12 | Playwright web (hosted mock) | e2e/session.spec.ts | DB-12: sign-out keeps the remote Bookshelf view hidden on Back | automated | Verifies signed-out Bookshelf copy and hidden Stories after browser Back. |
| DB-13 | Playwright web (flag variants) | e2e/readers-flag.spec.ts | DB-13: Readers availability follows the flag and hosted provider | automated | Covers hosted flag on/off and local provider behavior. |
| DB-14 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-14: invitee receives only the selected Bookshelves | automated | Asserts the mock send payload contains only selected shelf IDs. |
| DB-15 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-02: accepted Reader opens the invited Bookshelf | automated | Shared with DB-02; the ready message is shown only after server acceptance. |
| DB-16 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-16: Parent can cancel a pending invitation inline | automated | Checks inline confirmation, Back, and confirmation of cancel. |
| DB-17 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-17: resending issues a replacement invitation token | automated | Reads the synthetic replacement token from mock state. |
| DB-17a | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-17a: the old invitation link expires after resend | automated | Resends, then tries the old synthetic link. |
| DB-18 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-18: expired, declined, and removed rows prefill a new invitation | automated | Covers all three statuses and both invitation action labels. |
| DB-19 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-19: Parent can keep or remove an active Reader | automated | Checks inline keep/remove confirmation and loss of Reader access. |
| DB-20 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-20: re-inviting a removed Reader restores earlier Stories after acceptance | automated | The previously shared synthetic Story reappears after re-invite and acceptance. |
| DB-21 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-21: Readers empty state and subline follow the current app copy | automated | Current app copy matches the expected subline and empty state. |
| DB-22 | Playwright web (hosted mock) | e2e/readers-manage.spec.ts | DB-22: active Reader row offers direct story and removal actions | fixme | needs #79: sanitized Readers row testIDs. |
| DB-23 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-23: invite screen shows its heading and form copy | automated | Current app heading and subline match expected copy. |
| DB-24 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-24: current Bookshelf starts selected and none selected blocks sending | automated | Verifies no send request is made when the selection is empty. |
| DB-25 | clock | e2e/readers-invite.spec.ts | DB-25: a new invitation shows its deterministic seven-day expiry | clock | Uses page.clock; the mock expiry date is seven days after issue. |
| DB-26 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-04: invitee confirms before declining and receives no Bookshelf access | automated | Shared with DB-04 and INV-10. |
| DB-27 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-27: a different signed-in email cannot accept the invitation | automated | Uses a second synthetic account. |
| DB-28 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-28: a signed-out invitee can request a sign-in link | automated | Asserts the sign-in link request against the local mock; no email is sent. |
| DB-29 | Playwright web (hosted mock) | e2e/readers-flag.spec.ts | DB-29: non-Parent cannot manage Readers from a direct route | automated | Checks the direct route and hidden Bookshelf entry for a Reader. |
| DB-30 | Playwright web (local) | e2e/readers-flag.spec.ts | DB-30: local mode explains that Readers require the hosted preview | automated | Navigates through the local dev identity and Bookshelf screens. |
| DB-31 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-31: self-invite error is shown from the synthetic server response | doc-conflict | Asserts undocumented server response copy verbatim (DRIFT-17). |
| DB-32 | web-limited | e2e/readers-invite.spec.ts | DB-32: captured synthetic send payload has the expected subject, expiry copy, and callback link | web-limited | Asserts the mock-captured payload only; no inbox or email delivery is used. |
| LIB-01 | Playwright web (hosted mock) | e2e/library.spec.ts | LIB-01: signed-out welcome offers account actions | automated | Implemented in this pass. |
| LIB-02 | Playwright web (local) | e2e/library.spec.ts | LIB-02: local dev build shows Your Library and its tagline | automated | Implemented in this pass. |
| LIB-03 | Playwright web (local) | e2e/library.spec.ts | LIB-03: Parent Bookshelf rows show Story and Reader counts | automated | Checks a plural local Parent row; (planned) add zero, one, and many singular/plural cases. |
| LIB-04 | Playwright web (local) | e2e/library.spec.ts | LIB-04: Parent can open Add a Child from Your Library | automated | (planned) Add the tagged test in the listed spec file. |
| LIB-05 | Playwright web (local) | e2e/library.spec.ts | LIB-05: child name is required before creating a Bookshelf | automated | (planned) Add the tagged test in the listed spec file. |
| LIB-06 | Playwright web (local) | e2e/library.spec.ts | LIB-06: Bookshelf header and signed-in unknown Bookshelf route | fixme | (planned) test.fixme with the stated blocker: spec flagged item F7 #1: signed-in unknown Bookshelf currently shows sign-in copy. |
| LIB-07 | Playwright web (hosted mock) | e2e/library.spec.ts | LIB-07: Parent sees the Readers entry and Reader does not | doc-conflict | (planned) Assert current app behavior and add a doc-conflict annotation; app provides a Readers link rather than the documented tab. |
| LIB-08 | Playwright web (local) | e2e/story-player.spec.ts | LIB-08: Story cards show title, Reader, date, and newest-first order | automated | (planned) Add the tagged test in the listed spec file. |
| LIB-09 | Playwright web (local) | e2e/library.spec.ts | LIB-09: Parent and Reader see the correct Story action | automated | (planned) Add the tagged test in the listed spec file. |
| LIB-10 | Playwright web (local) | e2e/story-player.spec.ts | LIB-10: Reader sees only their own Stories | automated | (planned) Add the tagged test in the listed spec file. |
| LIB-11 | Playwright web (local) | e2e/library.spec.ts | LIB-11: Parent empty Bookshelf shows the first-Story actions | automated | (planned) Add the tagged test in the listed spec file. |
| LIB-12 | Playwright web (local) | e2e/library.spec.ts | LIB-12: Reader empty Bookshelf offers Record a Story | automated | (planned) Add the tagged test in the listed spec file. |
| LIB-13 | Playwright web (hosted mock) | e2e/story-player.spec.ts | LIB-13: Parent removes and restores a hosted Story | fixme | (planned) test.fixme with the stated blocker: awaiting Jake: restore is offered only immediately after removal and errors in local mode; Parent also gets Remove but not Delete. |
| LIB-14 | not built | — | — | not built | Not built in the app; no Playwright test. |
| LIB-14a | Playwright web (hosted mock) | e2e/story-player.spec.ts | LIB-14a: Reader deletes and restores a hosted Story | fixme | (planned) test.fixme with the stated blocker: awaiting Jake: restore is offered only immediately after deletion; Parent also gets Remove but not Delete. |
| LIB-15 | not built | — | — | not built | Not built in the app; no Playwright test. |
| LIB-16 | Playwright web (local + hosted mock) | e2e/library.spec.ts | LIB-16: unknown route offers a return to Your Library | fixme | (planned) test.fixme with the stated blocker: spec flagged item copy style #8: not-found/error copy needs curly apostrophes. |
| REC-01 | Playwright web (local) | e2e/recording.spec.ts | REC-01: record flow offers book or personal Story | automated | (planned) Add the tagged test in the listed spec file. |
| REC-02 | Playwright web (local) | e2e/recording.spec.ts | REC-02: book search and manual entry have the required actions | automated | (planned) Add the tagged test in the listed spec file. |
| REC-03 | not built | — | — | not built | Not built in the app; no Playwright test. |
| REC-03a | Playwright web (local) | e2e/recording.spec.ts | REC-03a: curated in-app public-domain search filters results | fixme | (planned) test.fixme with the stated blocker: awaiting Jake: only two curated books are available. |
| REC-04 | Playwright web (local) | e2e/recording.spec.ts | REC-04: personal prompts use the selected child's name | automated | (planned) Add the tagged test in the listed spec file. |
| REC-05 | Playwright web (local) | e2e/recording.spec.ts | REC-05: personal Story has no title field before recording | automated | (planned) Add the tagged test in the listed spec file. |
| REC-06 | Playwright web (local) | e2e/recording.spec.ts | REC-06: record review keeps at least one recipient Bookshelf selected | automated | (planned) Add the tagged test in the listed spec file. |
| REC-07 | Playwright web (local) | e2e/recording.spec.ts | REC-07: Add to action reflects the selected Bookshelf count | automated | (planned) Add the tagged test in the listed spec file. |
| REC-08 | web-limited | — | — | web-limited | Native camera, microphone, orientation, or device path; no web test for this behavior. |
| REC-09 | web-limited | — | — | web-limited | Native camera, microphone, orientation, or device path; no web test for this behavior. |
| REC-10 | web-limited | — | — | web-limited | Native camera, microphone, orientation, or device path; no web test for this behavior. |
| REC-11 | web-limited | — | — | web-limited | Native camera, microphone, orientation, or device path; no web test for this behavior. |
| REC-12 | web-limited | — | — | web-limited | Native camera, microphone, orientation, or device path; no web test for this behavior. |
| REC-13 | Playwright web (local) | e2e/recording.spec.ts | REC-13: sample review can discard with the web confirmation | automated | (planned) Add the tagged test in the listed spec file. |
| REC-14 | Playwright web (local) | e2e/recording.spec.ts | REC-14: sample review shows the current save state and actions | automated | (planned) Add the tagged test in the listed spec file. |
| REC-15 | web-limited | e2e/recording.spec.ts | REC-15: web confirmation copy and sample-take reuse | web-limited | (planned) Test reachable web confirmation and sample reuse; native Keep last take remains a device check. |
| REC-16 | not built | — | — | not built | Not built in the app; no Playwright test. |
| REC-17 | Playwright web (hosted mock) | e2e/recording.spec.ts | REC-17: failed publish keeps the review available for retry | automated | (planned) Add the tagged test in the listed spec file. |
| REC-18 | not built | — | — | not built | Not built in the app; no Playwright test. |
| REC-18a | Playwright web (local) | e2e/recording.spec.ts | REC-18a: successful add opens the Story Player on the selected Bookshelf | automated | (planned) Add the tagged test in the listed spec file. |
| REC-19 | Playwright web (local) | e2e/recording.spec.ts | REC-19: durable draft remains available after reload | automated | (planned) Add the tagged test in the listed spec file. |
| REC-20 | Playwright web (local) | e2e/recording.spec.ts | REC-20: note label, length limit, save, and error copy are covered | fixme | (planned) test.fixme with the stated blocker: Garnet: confirm the draft note label and expected error copy before asserting either copy. |
| REC-21 | Playwright web (local) | e2e/recording.spec.ts | REC-21: non-owner cannot change a Story note | fixme | (planned) test.fixme with the stated blocker: Vivi's PR: non-owner note feedback is not surfaced as specified. |
| REC-22 | not built | — | — | not built | Not built in the app; no Playwright test. |
| PLY-01 | Playwright web (local) | e2e/story-player.spec.ts | PLY-01: playback reaches Up Next with next-Story actions | automated | (planned) Add the tagged test in the listed spec file. |
| PLY-02 | Playwright web (local) | e2e/story-player.spec.ts | PLY-02: last Story reaches The End with replay actions | automated | (planned) Add the tagged test in the listed spec file. |
| PLY-03 | Playwright web (hosted mock) | e2e/story-player.spec.ts | PLY-03: unavailable media shows error and retry | automated | (planned) Add the tagged test in the listed spec file. |
| PLY-04 | Playwright web (local + hosted mock) | e2e/story-player.spec.ts | PLY-04: unknown Story and malformed hosted Story IDs show not-found | fixme | (planned) test.fixme with the stated blocker: Vivi's PR / spec flagged item F7: malformed hosted Story IDs should show not-found; copy style #8 also applies. |
| PLY-05 | Playwright web (local + hosted mock) | e2e/story-player.spec.ts | PLY-05: playback waits for Play and pause keeps the player in place | fixme | (planned) test.fixme with the stated blocker: Vivi's PR / spec flagged item F8: no-clip card needs body copy and one action; assert presence only after implementation. |
| TTL-01 | Playwright web (local) | e2e/story-player.spec.ts | TTL-01: draft review labels the optional Story title | automated | (planned) Add the tagged test in the listed spec file. |
| TTL-02 | Playwright web (local) | e2e/story-player.spec.ts | TTL-02: Story title placeholder follows product copy | fixme | (planned) test.fixme with the stated blocker: Garnet: confirm whether the PRD placeholder or the current app placeholder is the intended copy. |
| TTL-03 | Playwright web (local) | e2e/story-player.spec.ts | TTL-03: title entry trims, caps length, and updates the counter | automated | (planned) Add the tagged test in the listed spec file. |
| TTL-04 | Playwright web (local) | e2e/story-player.spec.ts | TTL-04: untitled Story uses Book, prompt, then fallback title | automated | (planned) Add the tagged test in the listed spec file. |
| TTL-05 | Playwright web (local) | e2e/story-player.spec.ts | TTL-05: owning Reader can save and clear a published title | automated | (planned) Add the tagged test in the listed spec file. |
| TTL-06 | Playwright web (local) | e2e/story-player.spec.ts | TTL-06: published Story title edits inline on the Story page | doc-conflict | (planned) Assert current app behavior and add a doc-conflict annotation; master copy still describes a menu; app edits inline. |
| TTL-07 | Playwright web (local) | e2e/story-player.spec.ts | TTL-07: only the owning Reader can edit a Story title | automated | (planned) Add the tagged test in the listed spec file. |
| TTL-08 | Playwright web (hosted mock) | e2e/story-player.spec.ts | TTL-08: removed Reader cannot edit until re-invited | automated | (planned) Add the tagged test in the listed spec file. |
| EXP-01 | clock | e2e/expiry.spec.ts | EXP-01: unsent draft expires fourteen days after creation | clock | (planned) Use page.clock before first navigation and deterministic mock dates. |
| EXP-02 | clock | e2e/expiry.spec.ts | EXP-02: expiry warning changes at three, two, and one days | clock | (planned) Use page.clock before first navigation and deterministic mock dates. |
| EXP-03 | clock | e2e/expiry.spec.ts | EXP-03: warning explains the fourteen-day removal period | clock | (planned) Use page.clock before first navigation and deterministic mock dates. |
| EXP-04 | clock | e2e/expiry.spec.ts | EXP-04: day-seven reminder appears at the correct time | clock | (planned) Use page.clock before first navigation and deterministic mock dates. |
| EXP-05 | clock | e2e/expiry.spec.ts | EXP-05: warning replaces reminders and dismissal does not suppress it | clock | (planned) Use page.clock before first navigation and deterministic mock dates. |
| EXP-06 | clock | e2e/expiry.spec.ts | EXP-06: expiry warning is hidden from Parents, including for their drafts | fixme | (planned) test.fixme with the stated blocker: awaiting Jake: Parent-owned drafts currently expire on day 14 without a warning. |
| EXP-07 | clock | e2e/expiry.spec.ts | EXP-07: restored drafts do not auto-expire | clock | (planned) Use page.clock before first navigation and deterministic mock dates. |
| EXP-08 | clock | e2e/expiry.spec.ts | EXP-08: invitation expiry is seven days after issue | clock | (planned) Use page.clock before first navigation and deterministic mock dates. |
| INV-01 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-01: hosted callback hides family details before acceptance | automated | Shared with DB-01. |
| INV-02 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-02: accepted Reader opens the invited Bookshelf | automated | Shared with DB-02 and DB-15. |
| INV-03 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-06: active duplicate invitation shows the current server response | doc-conflict | PRD wording differs from the current active-duplicate response. |
| INV-04 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | INV-04: pending duplicate invitation offers resend or cancel | automated | Asserts the current pending-duplicate response. |
| INV-05 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-16: Parent can cancel a pending invitation inline | automated | Shared with DB-16. |
| INV-06 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts; e2e/callback.spec.ts | DB-17: resending issues a replacement invitation token; DB-17a: the old invitation link expires after resend | automated | Covers both issuance and invalidation of the old link. |
| INV-07 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-07: legacy invitation cannot be resent | automated | Shared with DB-07. |
| INV-08 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-18: expired, declined, and removed rows prefill a new invitation | automated | Shared with DB-18. |
| INV-09 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-05: expired invitation displays recovery instructions | automated | Shared with DB-05. |
| INV-10 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-04: invitee confirms before declining and receives no Bookshelf access | automated | Shared with DB-04 and DB-26. |
| INV-11 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-03: an unconfirmed invited email cannot accept; DB-27: a different signed-in email cannot accept the invitation | automated | Covers unconfirmed and wrong-email accounts. |
| INV-12 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-21: Readers empty state and subline follow the current app copy | automated | Current app copy matches expected subline and empty state. |
| INV-13 | not built | — | — | not built | Not built in the app; no Playwright test. |
| INV-14 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-23: invite screen shows its heading and form copy | automated | Current app heading and subline match expected copy. |
| INV-15 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | INV-15: invite form exposes its fields and Select All action | automated | Checks name/email fields, shelf checkboxes, and Select All. |
| INV-16 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-19: Parent can keep or remove an active Reader | automated | Shared with DB-19. |
| INV-17 | Playwright web (hosted mock) | e2e/readers-manage.spec.ts | INV-17: Reader rows display statuses, expiry, and story actions | fixme | needs #79: sanitized Readers row testIDs. |
| INV-18 | clock | e2e/callback.spec.ts | DB-08: invitation fragment is removed from the callback URL and history; DB-08: query token is ignored and stripped; DB-10: pending invitation survives a new tab and reload, then expires after one hour | clock | Includes URL/history checks and the one-hour clock case. |
| INV-19 | Playwright web (flag variants) | e2e/readers-flag.spec.ts | DB-13: Readers availability follows the flag and hosted provider | automated | Shared with DB-13. |
| INV-20 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | INV-20: Readers list errors hide empty states and support retry | automated | Checks retry call count and empty-state suppression. |
| INV-21 | Playwright web (hosted mock) | e2e/session.spec.ts | INV-21: hosted sign-out clears the pending invitation and shows signed-out copy; INV-21 (spec flagged item F5#6): failed sign-out shows its own copy and clears pending invitation | fixme | Vivi's PR: failed sign-out message needs its own copy; the successful path is automated. |
| INV-22 | Playwright web (local) | e2e/session.spec.ts | INV-22: local dev sign-out clears the pending invitation | automated | Checks the local dev sign-out flow. |
| INV-23 | Playwright web (hosted mock) | e2e/readers-flag.spec.ts | INV-23: flag-off callback clears unavailable pending invitations; INV-23 (spec flagged item F6): stale pending invitation lifetime on a plain slash load | fixme | Freya: stale pending invitation lifetime on plain / is unresolved; callback cleanup is automated. |
| ORI-01 | Playwright web | e2e/a11y.spec.ts | ORI-01: key screens work in portrait and landscape | automated | (planned) Add the tagged test in the listed spec file. |
| ORI-02 | web-limited | — | — | web-limited | Native camera, microphone, orientation, or device path; no web test for this behavior. |
| ORI-03 | web-limited | — | — | web-limited | Native camera, microphone, orientation, or device path; no web test for this behavior. |
| TRM-01 | Playwright web (local) | e2e/terminology.spec.ts | TRM-01: screens use Your Library as the product term | automated | (planned) Add the tagged test in the listed spec file. |
| TRM-02 | Playwright web (local) | e2e/terminology.spec.ts | TRM-02: customer copy avoids videos, files, uploads, and content | automated | (planned) Add the tagged test in the listed spec file. |
| TRM-03 | Playwright web (local) | e2e/terminology.spec.ts | TRM-03: Your Library and Bookshelf use the selected tagline | automated | (planned) Add the tagged test in the listed spec file. |
| TRM-04 | Playwright web (local) | e2e/terminology.spec.ts | TRM-04: copy says read to the child rather than read for | automated | (planned) Add the tagged test in the listed spec file. |
| TRM-05 | Playwright web (local) | e2e/terminology.spec.ts | TRM-05: capitalization follows the agreed product noun rule | fixme | (planned) test.fixme with the stated blocker: Garnet: the capitalization rule for product nouns is not defined. |
| TRM-06 | Playwright web (local) | e2e/terminology.spec.ts | TRM-06: sample names do not appear as real customer-facing copy | automated | (planned) Add the tagged test in the listed spec file. |
| A11Y-01 | Playwright web | e2e/a11y.spec.ts | A11Y-01: interactive controls and video have accessible names and roles | automated | (planned) Add the tagged test in the listed spec file. |
| A11Y-02 | Playwright web | e2e/a11y.spec.ts | A11Y-02: interactive targets meet the forty-four-pixel minimum | fixme | (planned) test.fixme with the stated blocker: known app bug: Readers and Invite header Back targets are 30×30; isolate with test.fail and an app-bug annotation. |
| A11Y-03 | Playwright web | e2e/a11y.spec.ts | A11Y-03: 390, 430, and landscape layouts have no horizontal overflow | automated | (planned) Add the tagged test in the listed spec file. |
| A11Y-04 | Playwright web | e2e/a11y.spec.ts | A11Y-04: keyboard focus reaches each screen's primary action | automated | (planned) Add the tagged test in the listed spec file. |

## Flagged items

- **F5 — sign-out:** DB-11 tests Supabase SIGNED_OUT clearing the pending invite from another tab. INV-21 and INV-22 cover successful hosted and local sign-out; INV-21 also has the F5#6 fixme for failed-sign-out copy and pending-entry cleanup until Vivi's change lands.
- **F6 — pending invite cleanup:** INV-23 tests callback cleanup for flag-off query and fragment links. Stale-entry lifetime on a plain slash route remains a Freya fixme under INV-23.
- **F7 — unknown routes and list errors:** LIB-16 covers an unknown route; LIB-06 carries the signed-in unknown Bookshelf fixme; PLY-04 carries the malformed hosted Story ID fixme; INV-20 covers Readers list errors and retry.
- **F8 — no-clip Story:** PLY-05 covers play/pause normally and carries a fixme for the missing no-clip body/action. After implementation, assert body and one action without locking the copy.
- **Copy style #8:** LIB-16 and PLY-04 carry fixmes for curly apostrophes in not-found/error messages.

## Counts summary

| Status | Rows |
| --- | ---: |
| automated | 83 |
| clock | 10 |
| web-limited | 9 |
| not built | 7 |
| doc-conflict | 5 |
| fixme | 17 |
| **Total** | **131** |

## Rows needing Garnet

- **DB-05:** DRIFT-14 leaves the recovery action returning to Your Library; confirm whether that destination is intended.
- **DB-31:** decide whether the undocumented self-invite/server error copy should be added to product docs.
- **PLY-05:** provide the no-clip card body copy; the test will assert only that body text and one action exist.
- **REC-20:** confirm the expected draft note label and error copy.
- **TTL-02:** choose between the PRD placeholder and current app placeholder.
- **TRM-05:** define which product nouns require capitalization.
