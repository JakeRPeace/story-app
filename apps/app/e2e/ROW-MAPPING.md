# Web UI behavior row mapping

This table maps behavior test rows to their exact Playwright test title and final status. Shared tests appear under every row tag they cover. The sample web review retains its reachable browser assertions and documents the missing browser video element in a web-limited annotation. From `apps/app`, run `node e2e/scripts/check-row-mapping.mjs` to check this table against in-repository tagged tests. External spec comparison is optional: pass its path as an argument or set `ROW_MAPPING_SPEC`.

| Row | Spec category (from Web test) | Spec file | Test title(s) | Status | Notes |
| --- | --- | --- | --- | --- | --- |
| DB-01 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-01: hosted callback hides family details before acceptance | automated | Automated Playwright assertion. |
| DB-02 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-02: accepted Reader opens the invited Bookshelf | automated | Automated Playwright assertion. |
| DB-03 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-03: an unconfirmed invited email cannot accept | automated | Automated Playwright assertion. |
| DB-04 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-04: invitee confirms before declining and receives no Bookshelf access | automated | Automated Playwright assertion. |
| DB-05 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-05: expired invitation displays recovery instructions | automated | Asserts the recovery instructions and the Go to Your Library action. |
| DB-06 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-06: active duplicate invitation shows the decided server copy | automated | Asserts the decided server message exactly and confirms no pending relationship is created. |
| DB-07 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-07: legacy invitation cannot be resent | automated | Automated Playwright assertion. |
| DB-08 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-08: invitation fragment is removed from the callback URL and history<br>DB-08: query token is ignored and stripped | automated | Automated Playwright assertion. |
| DB-09 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-09: invitation token stays out of logs and unrelated requests | automated | Automated Playwright assertion. |
| DB-10 | clock | e2e/callback.spec.ts | DB-10: pending invitation survives a new tab and reload, then expires after one hour | clock | Uses page.clock with a fixed synthetic start time. |
| DB-11 | Playwright web (hosted mock) | e2e/session.spec.ts | DB-11: Supabase SIGNED_OUT clears a pending invitation started elsewhere | automated | Automated Playwright assertion. |
| DB-12 | Playwright web (hosted mock) | e2e/session.spec.ts | DB-12: sign-out keeps the remote Bookshelf view hidden on Back | automated | Automated Playwright assertion. |
| DB-13 | Playwright web (flag variants) | e2e/readers-flag.spec.ts | DB-13: Readers availability follows the flag and hosted provider | automated | Automated Playwright assertion. |
| DB-14 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-14: invitee receives only the selected Bookshelves | automated | Automated Playwright assertion. |
| DB-15 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-02: accepted Reader opens the invited Bookshelf | automated | Automated Playwright assertion. |
| DB-16 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-16: Parent can cancel a pending invitation inline | automated | Automated Playwright assertion. |
| DB-17 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-17: resending issues a replacement invitation token | automated | Automated Playwright assertion. |
| DB-17a | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-17a: the old invitation link expires after resend | automated | Automated Playwright assertion. |
| DB-18 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-18: expired, declined, and removed rows prefill a new invitation | automated | Automated Playwright assertion. |
| DB-19 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-19: Parent can keep or remove an active Reader | automated | Automated Playwright assertion. |
| DB-20 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-20: re-inviting a removed Reader restores earlier Stories after acceptance | automated | Automated Playwright assertion. |
| DB-21 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-21: Readers empty state and subline follow the current app copy | automated | Automated Playwright assertion. |
| DB-22 | Playwright web (hosted mock) | e2e/readers-manage.spec.ts | DB-22: active Reader row offers direct story and removal actions | automated | Automated Playwright assertion using the sanitized Reader row testIDs. |
| DB-23 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-23: invite screen shows its heading and form copy | automated | Automated Playwright assertion. |
| DB-24 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-24: current Bookshelf starts selected and none selected blocks sending | automated | Automated Playwright assertion. |
| DB-25 | clock | e2e/readers-invite.spec.ts | DB-25: a new invitation shows its deterministic seven-day expiry | clock | Uses page.clock with a fixed synthetic start time. |
| DB-26 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-04: invitee confirms before declining and receives no Bookshelf access | automated | Declined state asserts Go to Your Library and no Return to Bookshelf action. |
| DB-27 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-27: a different signed-in email cannot accept the invitation | automated | Automated Playwright assertion. |
| DB-28 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-28: a signed-out invitee can request a sign-in link | automated | Automated Playwright assertion. |
| DB-29 | Playwright web (hosted mock) | e2e/readers-flag.spec.ts | DB-29: non-Parent cannot manage Readers from a direct route | automated | Automated Playwright assertion. |
| DB-30 | Playwright web (local) | e2e/readers-flag.spec.ts | DB-30: local mode explains that Readers require the hosted preview | automated | Automated Playwright assertion. |
| DB-31 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-31: self-invite error explains how to correct the email | automated | Asserts the exact curly-apostrophe server copy. |
| DB-32 | web-limited | e2e/readers-invite.spec.ts | DB-32: captured synthetic send payload has the expected subject, expiry copy, and callback link | web-limited | Partial web assertion: Checks the mock-captured email payload; no inbox or external mail delivery is used. |
| LIB-01 | Playwright web (hosted mock) | e2e/library.spec.ts | LIB-01: signed-out welcome offers account actions | automated | Automated Playwright assertion. |
| LIB-02 | Playwright web (local) | e2e/library.spec.ts | LIB-02: local dev build shows Your Library and its tagline | automated | Automated Playwright assertion. |
| LIB-03 | Playwright web (hosted mock) | e2e/library.spec.ts | LIB-03: Parent Bookshelf rows show Story and Reader counts | automated | Asserts the fixture’s exact count: 0 Stories · 1 Reader. |
| LIB-04 | Playwright web (local) | e2e/library.spec.ts | LIB-04: Parent can open Add a Child from Your Library | automated | Automated Playwright assertion. |
| LIB-05 | Playwright web (local) | e2e/library.spec.ts | LIB-05: child name is required and avatar can be skipped | automated | Automated Playwright assertion. |
| LIB-06 | Playwright web (local) | e2e/library.spec.ts | LIB-06: Bookshelf header shows the child name and selected tagline<br>LIB-06 (spec flagged item F7): signed-in unknown Bookshelf shows not-found | fixme | test.fixme: Vivi's PR: unknown Bookshelf while signed in should show not-found. |
| LIB-07 | Playwright web (hosted mock) | e2e/library.spec.ts | LIB-07: Parent sees the Readers entry as a link; Reader does not | automated | Parent sees a Readers link button; Reader sees no Readers link, matching the decided behavior. |
| LIB-08 | Playwright web (local) | e2e/library.spec.ts | LIB-08: Story cards show title, reader, date, and newest-first order | automated | Automated Playwright assertion. |
| LIB-09 | Playwright web (local) | e2e/library.spec.ts | LIB-09: Parent and Reader see their Bookshelf-specific Story actions | automated | Automated Playwright assertion. |
| LIB-10 | Playwright web (hosted mock) | e2e/library.spec.ts | LIB-10: Reader sees only Stories they created | automated | Reader Bookshelf heading is the child’s Bookshelf name; tagline is Your Stories for [child]; cards omit Read by. |
| LIB-10a | Playwright web (hosted mock + local) | e2e/library.spec.ts | LIB-10a: Reader Library groups Stories by child without Read by<br>LIB-10a (local): demo Reader Library keeps a heading per child | automated | Hosted mock covers one-child grouping with a Bookshelf link row; local demo Reader asserts a Bookshelf link per accessible child and omits Read by. |
| LIB-10b | Playwright web (hosted mock) | e2e/library.spec.ts | LIB-10b: Parent Bookshelf still shows Read by on Story cards | automated | Parent view keeps Bookshelf name, tagline, and Read by attribution. |
| LIB-11 | Playwright web (local) | e2e/library.spec.ts | LIB-11: Parent empty Bookshelf shows first-Story and invite actions | automated | Automated Playwright assertion. |
| LIB-12 | Playwright web (local) | e2e/library.spec.ts | LIB-12: Reader empty Bookshelf offers its own Story action | automated | Automated Playwright assertion. |
| LIB-13 | Playwright web (hosted mock) | e2e/library.spec.ts | LIB-13: hosted Parent restore timing and local restore error<br>LIB-13: owner Parent gets Delete for their own Story | fixme | test.fixme: Awaiting Jake: restore is offered only immediately after removal despite the 30-day copy, and restore errors in local mode.; owner Parent creator gets Delete per #79. |
| LIB-14 | Playwright web (hosted mock) | e2e/library.spec.ts | LIB-14: Reader Recently Deleted list and restore | automated | Covers named delete confirmation, Cancel, busy Delete, Recently Deleted load retry, title and remaining days, and Restore. |
| LIB-14a | Playwright web (hosted mock) | e2e/library.spec.ts | LIB-14a: hosted Reader restore timing after deletion | fixme | test.fixme: Post-#79 follow-up: the hosted 30-day restore cutoff still needs a clocked e2e assertion. |
| LIB-15 | not built | e2e/library.spec.ts | LIB-15: Parent notification offers read and tap-through actions | not built | test.skip: Not built: Parent notifications are deferred from MVP (DRIFT-13). |
| LIB-16 | Playwright web (local + hosted mock) | e2e/library.spec.ts | LIB-16: unknown route shows curly-apostrophe not-found copy | automated | Asserts the not-found heading with the curly-only apostrophe matcher and the Back to Your Library link. |
| REC-01 | Playwright web (local) | e2e/recording.spec.ts | REC-01: record flow offers book or personal Story | automated | Automated Playwright assertion. |
| REC-02 | Playwright web (local) | e2e/recording.spec.ts | REC-02: book search and manual entry have the required actions | automated | Automated Playwright assertion. |
| REC-03 | not built | e2e/recording.spec.ts | REC-03: Open Library book search | not built | test.skip: Not built: Open Library search is deferred from MVP (DRIFT-13). |
| REC-03a | Playwright web (local) | e2e/recording.spec.ts | REC-03a: curated in-app public-domain search filters results | automated | Asserts both curated books, a matching query, and the no-results state for a non-matching query. |
| REC-04 | Playwright web (local) | e2e/recording.spec.ts | REC-04: personal prompts use the selected child’s name | automated | Automated Playwright assertion. |
| REC-05 | Playwright web (local) | e2e/recording.spec.ts | REC-05: personal Story has no title field before recording | automated | Automated Playwright assertion. |
| REC-06 | Playwright web (local) | e2e/recording.spec.ts | REC-06: record review keeps at least one recipient Bookshelf selected | automated | Automated Playwright assertion. |
| REC-07 | Playwright web (local) | e2e/recording.spec.ts | REC-07: Add to action reflects the selected Bookshelf count | automated | Automated Playwright assertion. |
| REC-08 | web-limited | e2e/recording.spec.ts | REC-08: native recording setup instructions | web-limited | test.skip: Web-limited: the native camera setup is not mounted on web. |
| REC-09 | web-limited | e2e/recording.spec.ts | REC-09: native recording tips | web-limited | test.skip: Web-limited: recording tips require native camera setup. |
| REC-10 | web-limited | e2e/recording.spec.ts | REC-10: recording countdown and indicator | web-limited | test.skip: Web-limited: countdown and capture indicator require native recording. |
| REC-11 | web-limited | e2e/recording.spec.ts | REC-11: stop recording confirmation | web-limited | test.skip: Web-limited: stop confirmation requires an active native take. |
| REC-12 | web-limited | e2e/recording.spec.ts | REC-12: leave recording confirmation | web-limited | test.skip: Web-limited: leave confirmation requires an active native take. |
| REC-13 | Playwright web (local) | e2e/recording.spec.ts | REC-13: sample review can discard with the web confirmation | automated | Automated Playwright assertion. |
| REC-14 | Playwright web (local) | e2e/recording.spec.ts | REC-14: sample review shows the current save state and actions | web-limited | Partial web assertion: The sample web review exposes its ready state and actions, but expo-video renders no browser video element; inline preview playback needs device QA. |
| REC-15 | web-limited | e2e/recording.spec.ts | REC-15: web confirmation copy and sample-take reuse | web-limited | Partial web assertion: Keep last take is native-only; web checks the confirmation and sample reuse. |
| REC-16 | not built | e2e/recording.spec.ts | REC-16: upload progress and rotating lines | not built | test.skip: Not built: upload progress is deferred from MVP (DRIFT-08). |
| REC-17 | Playwright web (hosted mock) | e2e/recording.spec.ts | REC-17: failed publish keeps the review available for retry | web-limited | test.skip: Web-limited: the hosted export omits the __DEV__ sample clip needed to create a publishable recording, so this failed-publish path cannot be reached. |
| REC-18 | not built | e2e/recording.spec.ts | REC-18: success screen and Done action | not built | test.skip: Not built: success screen is deferred from MVP (DRIFT-08). |
| REC-18a | Playwright web (local) | e2e/recording.spec.ts | REC-18a: successful add opens the Story Player on the selected Bookshelf | automated | Automated Playwright assertion. |
| REC-19 | Playwright web (local) | e2e/recording.spec.ts | REC-19: durable draft remains available after reload | automated | Automated Playwright assertion. |
| REC-20 | Playwright web (local) | e2e/recording.spec.ts | REC-20: note label, length limit, save, and error copy are covered | automated | Covers single and multiple recipient labels, the 280-character limit, successful note save, and the synthetic save error on the Story page. |
| REC-21 | Playwright web (local) | e2e/recording.spec.ts | REC-21: non-owner cannot change a Story note | fixme | test.fixme: Vivi's PR: non-owner note feedback is not surfaced as specified. |
| REC-22 | not built | e2e/recording.spec.ts | REC-22: hosted owner edits a published note | not built | test.skip: Not built: hosted published-note editing is not implemented. |
| PLY-01 | Playwright web (local) | e2e/story-player.spec.ts | PLY-01: playback reaches Up Next with next-Story actions | automated | Automated Playwright assertion. |
| PLY-02 | Playwright web (local) | e2e/story-player.spec.ts | PLY-02: last Story reaches The End with replay actions | automated | Automated Playwright assertion. |
| PLY-03 | Playwright web (hosted mock) | e2e/story-player.spec.ts | PLY-03: unavailable hosted media shows error and retry | automated | Automated Playwright assertion. |
| PLY-04 | Playwright web (local + hosted mock) | e2e/story-player.spec.ts | PLY-04: well-formed unknown hosted Story shows the not-found state<br>PLY-04 (spec flagged item F7): malformed Supabase Story ID shows not-found | fixme | test.fixme: Vivi's PR: malformed Story ID on Supabase should show not-found. Apostrophe-sensitive not-found copy accepts both straight and curly punctuation. |
| PLY-05 | Playwright web (local + hosted mock) | e2e/story-player.spec.ts | PLY-05: Play starts the Story; pause and resume keep the player in place<br>PLY-05 (spec flagged item F8): no-clip card has a body and one action | fixme | test.fixme: Vivi's PR: no-clip card needs body copy and one action; assert presence only, no copy. |
| TTL-01 | Playwright web (local) | e2e/story-player.spec.ts | TTL-01: draft review labels the optional Story title | automated | Automated Playwright assertion. |
| TTL-02 | Playwright web (local) | e2e/story-player.spec.ts | TTL-02: Story title placeholder follows product copy | automated | Asserts the input placeholder “Give your Story a name”. |
| TTL-03 | Playwright web (local) | e2e/story-player.spec.ts | TTL-03: title entry trims, caps length, and updates the counter | automated | Automated Playwright assertion. |
| TTL-04 | Playwright web (local) | e2e/story-player.spec.ts | TTL-04: untitled Story uses Book, prompt, then fallback title | automated | Automated Playwright assertion. |
| TTL-05 | Playwright web (local) | e2e/story-player.spec.ts | TTL-05: owning Reader can save and clear a published title | automated | Automated Playwright assertion. |
| TTL-06 | Playwright web (local) | e2e/story-player.spec.ts | TTL-06: published title editor is inline on the Story page | automated | App behavior is correct; docs follow the app. |
| TTL-07 | Playwright web (local) | e2e/story-player.spec.ts | TTL-07: only the Reader who recorded a Story can edit its title | automated | Automated Playwright assertion. |
| TTL-08 | Playwright web (hosted mock) | e2e/story-player.spec.ts | TTL-08: removed Reader loses Story access until re-invited | automated | Automated Playwright assertion. |
| EXP-01 | clock | e2e/expiry.spec.ts | EXP-01: unsent draft expires fourteen days after creation | clock | Uses page.clock with a fixed synthetic start time. |
| EXP-02 | clock | e2e/expiry.spec.ts | EXP-02: expiry warning counts down, shows Finish Story, and opens the draft | clock | Uses page.clock; checks the day-11 to day-13 banner, Finish Story, and suppression of the duplicate expiry row. |
| EXP-03 | dropped | — | — | dropped | Dropped per Garnet: the 14-day subline was removed from the product. |
| EXP-04 | clock | e2e/expiry.spec.ts | EXP-04: day-seven reminder appears at the correct time with all actions | clock | Uses page.clock with a fixed synthetic start time. |
| EXP-05 | clock | e2e/expiry.spec.ts | EXP-05: expiry warning replaces a dismissed reminder per draft | clock | Uses page.clock; checks that expiry copy replaces a dismissed reminder independently for each draft and suppresses the duplicate row. |
| EXP-06 | clock | e2e/expiry.spec.ts | EXP-06: Parent-owned drafts expire on day fourteen without a warning | fixme | test.fixme: Awaiting Jake: a Parent's drafts expire on day 14 with no warning. |
| EXP-07 | clock | e2e/expiry.spec.ts | EXP-07: restored draft does not auto-expire | clock | Uses page.clock with a fixed synthetic start time. |
| EXP-08 | clock | e2e/readers-invite.spec.ts | DB-25: a new invitation shows its deterministic seven-day expiry | clock | Uses page.clock with a fixed synthetic start time. |
| INV-01 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-01: hosted callback hides family details before acceptance | automated | Automated Playwright assertion. |
| INV-02 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-02: accepted Reader opens the invited Bookshelf | automated | Automated Playwright assertion. |
| INV-03 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-06: active duplicate invitation shows the decided server copy | automated | Asserts the decided server message exactly and confirms no pending relationship is created. |
| INV-04 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | INV-04: pending duplicate invitation offers resend or cancel | automated | Automated Playwright assertion. |
| INV-05 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-16: Parent can cancel a pending invitation inline | automated | Automated Playwright assertion. |
| INV-06 | Playwright web (hosted mock) | e2e/callback.spec.ts; e2e/readers-invite.spec.ts | DB-17a: the old invitation link expires after resend<br>DB-17: resending issues a replacement invitation token | automated | Automated Playwright assertion. |
| INV-07 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-07: legacy invitation cannot be resent | automated | Automated Playwright assertion. |
| INV-08 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-18: expired, declined, and removed rows prefill a new invitation | automated | Automated Playwright assertion. |
| INV-09 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-05: expired invitation displays recovery instructions | automated | Automated Playwright assertion. |
| INV-10 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-04: invitee confirms before declining and receives no Bookshelf access | automated | Automated Playwright assertion. |
| INV-11 | Playwright web (hosted mock) | e2e/callback.spec.ts | DB-03: an unconfirmed invited email cannot accept<br>DB-27: a different signed-in email cannot accept the invitation | automated | Automated Playwright assertion. |
| INV-12 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-21: Readers empty state and subline follow the current app copy | automated | Automated Playwright assertion. |
| INV-13 | not built | e2e/readers-manage.spec.ts | INV-13: Reader details screen is deferred from MVP | not built | test.skip: Not built: Reader details screen is deferred from MVP (DRIFT-05c). |
| INV-14 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-23: invite screen shows its heading and form copy | automated | Automated Playwright assertion. |
| INV-15 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | INV-15: invite form exposes its fields and Select All action | automated | Automated Playwright assertion. |
| INV-16 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | DB-19: Parent can keep or remove an active Reader | automated | Automated Playwright assertion. |
| INV-17 | Playwright web (hosted mock) | e2e/readers-manage.spec.ts | INV-17: Reader rows display statuses, expiry, and story actions | automated | Automated Playwright assertion using the sanitized Reader row testIDs; the removed row ID comes from READER_ROW_IDS.removed. |
| INV-18 | clock | e2e/callback.spec.ts | DB-08: invitation fragment is removed from the callback URL and history<br>DB-08: query token is ignored and stripped<br>DB-10: pending invitation survives a new tab and reload, then expires after one hour | clock | Uses page.clock with a fixed synthetic start time. |
| INV-19 | Playwright web (flag variants) | e2e/readers-flag.spec.ts | DB-13: Readers availability follows the flag and hosted provider | automated | Automated Playwright assertion. |
| INV-20 | Playwright web (hosted mock) | e2e/readers-invite.spec.ts | INV-20: Readers list errors hide empty states and support retry | automated | Automated Playwright assertion. |
| INV-21 | Playwright web (hosted mock) | e2e/session.spec.ts | INV-21: hosted sign-out clears the pending invitation and shows signed-out copy<br>INV-21 (spec flagged item F5#6): failed sign-out shows its own copy and clears pending invitation | fixme | test.fixme: Vivi's PR: failed sign-out shows “We couldn’t sign you out. Try again.” and still clears the pending invitation. |
| INV-22 | Playwright web (local) | e2e/session.spec.ts | INV-22: local dev sign-out clears the pending invitation | automated | Automated Playwright assertion. |
| INV-23 | Playwright web (hosted mock) | e2e/readers-flag.spec.ts | INV-23: flag-off callback clears unavailable pending invitations<br>INV-23 (spec flagged item F6): stale pending invitation lifetime on a plain slash load | fixme | test.fixme: Freya's call: stale pending invite lifetime on plain '/' load. |
| ORI-01 | Playwright web | e2e/a11y.spec.ts | ORI-01: Bookshelf is usable in portrait and landscape layouts | automated | Automated Playwright assertion. |
| ORI-02 | web-limited | e2e/a11y.spec.ts | ORI-02: active native recording locks orientation, then unlocks | web-limited | test.skip: Web-limited: orientation lock requires an active native camera take; web never mounts the recorder. |
| ORI-03 | web-limited | e2e/a11y.spec.ts | ORI-03: portrait Book Reading shows a dismissible landscape tip | web-limited | test.skip: Web-limited: the orientation tip is inside the native camera recorder and is not reachable on web. |
| TRM-01 | Playwright web (local) | e2e/terminology.spec.ts | TRM-01: Library appears only as Your Library | automated | Automated Playwright assertion. |
| TRM-02 | Playwright web (local) | e2e/terminology.spec.ts | TRM-02: customer-facing screens avoid videos, files, uploads, and content | automated | Automated Playwright assertion; flags upload and uploads alongside videos, files, and content. |
| TRM-03 | Playwright web (local) | e2e/terminology.spec.ts | TRM-03: Your Library and Bookshelf share the selected tagline | automated | Automated Playwright assertion. |
| TRM-04 | Playwright web (local) | e2e/terminology.spec.ts | TRM-04: invitation copy says read to the child, not read for the child | automated | Automated Playwright assertion. |
| TRM-05 | Playwright web (local) | e2e/terminology.spec.ts | TRM-05: product nouns follow the capitalization rule | automated | Scans visible text from authenticated captures of Your Library, Bookshelf, Record, search, manual-book, personal-selection, draft-review, Story, Readers, and Invite on all three viewport projects; flags lowercase product terms and straight apostrophes between letters. |
| TRM-06 | Playwright web (local) | e2e/terminology.spec.ts | TRM-06: example names stay out of synthetic customer-facing copy | automated | Automated Playwright assertion. |
| A11Y-01 | Playwright web | e2e/a11y.spec.ts | A11Y-01: interactive controls and the Story video have accessible names and roles | automated | Automated Playwright assertion. |
| A11Y-02 | Playwright web | e2e/a11y.spec.ts | A11Y-02: visible tap targets meet forty-four CSS pixels<br>A11Y-02: Bookshelf, Story Player, Your Library, Readers, and Delete confirm tap targets | automated | Readers and Invite use the shared 44×44 HeaderBackButton; both A11Y-02 tests assert every visible interactive control meets 44 CSS pixels. |
| A11Y-03 | Playwright web | e2e/a11y.spec.ts | A11Y-03: key screens have no horizontal overflow at each viewport | automated | Automated Playwright assertion. |
| A11Y-04 | Playwright web | e2e/a11y.spec.ts | A11Y-04: keyboard reaches primary actions and cannot focus covered video | automated | Automated Playwright assertion. |

## Flagged items

- **F5 — sign-out:** DB-11 covers Supabase SIGNED_OUT clearing a pending invitation started elsewhere; INV-21 and INV-22 cover successful hosted and local sign-out. INV-21 also has the requested Vivi fixme for failed-sign-out copy and pending-entry cleanup.
- **F6 — pending invitation cleanup:** INV-23 tests flag-off callback cleanup and carries the Freya fixme for stale-entry lifetime on a plain `/` load.
- **F7 — unknown routes and list errors:** LIB-16 covers an unknown route, LIB-06 carries the signed-in unknown Bookshelf fixme, PLY-04 carries the malformed Supabase Story ID fixme, and INV-20 covers Readers list errors and retry.
- **F8 — no-clip Story:** PLY-05 covers normal Play/pause/resume and carries the Vivi fixme; once implemented, assert that body copy and one action exist without asserting particular copy.
- **Copy style #8:** apostrophe-sensitive assertions expect curly punctuation; only the legacy server “can't be resent” response permits either style. The copy-only fixmes are resolved.

## Counts summary

| Status | Rows |
| --- | ---: |
| automated | 97 |
| clock | 9 |
| web-limited | 11 |
| not built | 6 |
| doc-conflict | 0 |
| fixme | 9 |
| partial | 0 |
| dropped | 1 |
| **Total** | **133** |

Playwright directives: `test.skip` = 14; `test.fixme` = 9; `test.fail` = 0; expected skipped outcomes (`test.skip` + `test.fixme`) = 23. The full suite reports the total skipped outcomes when run.

## Rows needing Garnet

None.
