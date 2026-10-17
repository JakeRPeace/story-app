# A-06 Recording and upload recovery: recommendation memo

> **Status note (2026-10-15):** Local draft expiry decided (Jake, 2026-10-15, relayed by Zidane): unsent drafts, including recorded ones, expire 14 days after creation; the app first shows a “This draft expires in 3 days” warning; restored/recovered drafts never auto-expire; the pending take and drafts touched in the last 10 minutes are protected from expiry. See the [decision register](../architecture/decision-register.md).
>
> **Earlier status note:** Partly decided (Jake, 2026-10-14, relayed by Zidane): on-device parts in scope, upload parts deferred to the cloud milestone; specific values (14-day draft, 7-day server expiry, etc.) are recommendations, not yet approved. See the [decision register](../architecture/decision-register.md).

**Status:** Freya proposal. Local draft expiry, the 3-day warning, and keeping the day-7 “Story waiting” reminder alongside it were approved by Jake on 2026-10-15 (see status note); the other detailed values are not yet approved. The cloud upload behaviors are now in the next milestone; proposed numbers remain assumptions until device validation and review.
**Issue:** #11. **Related:** A-05 (#8, approved 2026-10-14, gated on legal review with A-08), A-07 (#13), A-08 (#12). Complements Garnet's [A-04](A-04-backend.md) and [A-08](A-08-region-residency-storage.md) memos (PR #31).
**Source:** [Recording-recovery spike checklist](../testing/recording-recovery-spike.md) (scenario numbers below refer to it).

## Already agreed (not re-opened here)

- **Idempotency:** one submission = exactly one Story, one success screen, and one notification per distinct owning Parent (one Parent unless several families' Bookshelves are picked; P-09, Jake, 2026-10-17; per-Parent rule is an **Assumption (logged)**). The client creates a submission ID when the draft is made; the server dedupes on it (#18).
- **Interim copy rule:** the app never says "You can close the app" until A-06 is decided.
- **Local storage:** recordings live in app-private storage until the server confirms the upload; then the local copy is deleted. The Expo proof of concept has no app-level media encryption. Platform-managed file protection is an **Assumption (logged)** pending physical-device verification; do not claim that current local media is encrypted at rest until verified. App-level encryption is separate roadmap work.
- **Expiry:** unsent drafts expire on a fixed schedule, on the device and on the server (abandoned uploads are purged; ties into A-05 item 9).
- **Logs:** IDs only. Never media URLs, file names, Story titles, or people's names.
- **Recovery backups:** Story titles are stripped from local recovery backups (Freya, 2026-10-16); a draft restored from a backup shows the default title (Book title, prompt, or “Untitled Story”).
- **Deletion (A-05):** deleting removes every copy, including thumbnails, renditions, CDN and offline copies; backup restores reapply deletions.

## The core promise (one sentence)

**Once the Reader taps Finish and sees the review screen, the Story is safe on this phone until it is on the Bookshelf or the Reader discards it. Before Finish, we keep what we can but promise nothing after a force-quit.**

"Safe" means: the file is copied from the camera cache into app-private storage, flushed to disk, and its checksum recorded. Only then does the app show review.

## Recommendations

Each item: **default**, alternatives, tradeoffs (R = reliability, P = privacy, B = battery/storage, C = complexity, T = user trust).

### 1. Force-quit, memory kill, battery death (#1, #9, #10, #11, #13)
- **Default:** Finished drafts (after review) always survive and reopen on relaunch with **Your Story is still here.** Mid-recording: record in short segments (about 10 s) written to app storage; on relaunch, if usable segments exist, offer them as a draft ("We saved part of your Story") with **Keep** / **Record Again**. No promise of mid-recording recovery in any copy.
- **Alt A:** Mid-recording force-quit loses the recording; say nothing. Simpler, but a dead battery on a long reading loses everything.
- **Alt B:** Promise recovery of mid-recording work. Rejected: the OS can't guarantee it.
- **Tradeoffs:** Default is best R/T for little cost; segmenting adds C (stitch on upload or server). Segments use the same local storage and protection policy as the draft. Segments must be cleaned up with the draft.

### 2. Interruption: background, lock, call, alarm (#2, #3, #4)
- **Default:** Recording **stops** when the app leaves the foreground (no background recording). What was captured becomes a **reviewable draft**. On return: **Your Story is still here.** with **Keep going** (start a new segment appended to the same Story), **Review**, and **Record Again**.
- **Alt:** Continue recording audio/video in the background. Rejected: iOS blocks background camera; a hidden mic is a privacy and trust risk.
- **Alt:** Discard partial and ask to start over. Simpler, but breaks PRD §3 principle 4.
- **Tradeoffs:** Default protects P/T (no hidden capture) and R. "Keep going" needs append support (same segment mechanism as item 1). If append slips, ship Review/Record Again only.

### 3. Headphone/Bluetooth change (#6)
- **Default:** Keep recording; follow the OS input route; if the mic changes, show a small non-blocking note "Microphone changed". No auto-pause.
- **Alt:** Pause on route change and ask to resume. Safer for audio quality, more friction.
- **Tradeoffs:** Low C. Risk of a short gap in audio; spike measures it.

### 4. Pause, switch camera, rotate (#7)
- **Default:** One continuous Story (segments joined). Lock orientation at recording start to avoid mid-file rotation.
- **Alt:** Allow rotation mid-recording with rotation metadata. More C, odd playback.

### 5. Limits (#22)
- **Default:** Max **30 minutes** per Story; 720p. The current recorder requests **10 Mbps**, which is about 75 MB/min of video and about 2.25 GB for 30 min; its size guard allows about 2.51 GB including audio and 10% headroom. These are **Assumption (logged)** estimates until physical-device output is measured. Warn at 25 min ("5 minutes left") and auto-finish at 30 min into review. Reader copy: "Stories can be up to 30 minutes."
- **Alt A:** 60 min at 720p (more storage/upload time, more failed uploads on cellular).
- **Alt B:** 15 min at 1080p.
- **Tradeoffs:** 30 min covers a picture book or chapter reading with room; keeps B and upload R reasonable. Easy to raise later; hard to lower once promised. Tune after #22 numbers.

### 6. Low storage (#12)
- **Default:** Before recording, check free space. At the current 10 Mbps request, reserve about 2.25 GB for a 30-minute video plus 200 MB free-space reserve (about 2.45 GB total); calculate a shorter cap when space is lower. This estimate is **Assumption (logged)** pending device measurement. If space runs out mid-recording, stop, keep what was captured as a draft, and say so. Never delete other drafts automatically.
- **Alt:** Block recording below the threshold. Simpler, but frustrating for a short reading.
- **Tradeoffs:** Default best T; moderate C (estimate minutes from bitrate).

### 7. Low power mode (#13)
- **Default:** Recording works normally. Upload proceeds in the foreground; no special handling. Battery death = item 1.
- **Alt:** Warn below 10% battery before a long recording. Cheap; can add later.

### 8. Upload transport and retry (#14, #15)
- **Default:** Resumable chunked upload (e.g. tus or provider resumable/multipart), **8 MB chunks**, each chunk retried up to **5 times** with exponential backoff (1, 2, 4, 8, 16 s, with jitter). After that the screen shows **Your Story is safe. ❤️** + **Try Again**. Try Again resumes from the last confirmed chunk. Progress = confirmed bytes. Server verifies final checksum before creating the Story.
- **Alt A:** Single-request upload with whole-file retry. Simpler, poor on flaky networks.
- **Alt B:** Larger 16-32 MB chunks (fewer requests, more rework per failure).
- **Tradeoffs:** Default best R; moderate C; storage choice (A-04/A-08) must support resumable upload.

### 9. Auto-retry on relaunch (#16)
- **Default:** On relaunch with an unfinished upload, **auto-resume once** when the Reader opens the app on a working network, showing progress on the Bookshelf ("Adding your Story…"). If it fails, fall back to **Try Again**. Never auto-upload on cellular if the Reader picked Wi-Fi only (setting can come later).
- **Alt:** Always wait for Try Again. Simpler and more explicit, but Stories sit unsent.
- **Tradeoffs:** Default better R; idempotency makes it safe (no duplicates). Small C.

### 10. Background upload and "You can close the app" (#17)
- **Default (MVP):** Ask the Reader to keep the app open: "Keep the app open while we add your Story." If they leave, the upload continues where the OS allows; when they return it resumes. **Do not** use "You can close the app" in MVP. Update the UX reference (screen 12) to match.
- **Alt:** Use native background transfer (iOS background URLSession / Android WorkManager) and then allow "You can close the app. We'll let you know when it's ready." Requires a Reader notification (not in PRD §12) and a native module.
- **Tradeoffs:** Default is honest (T) and low C; slower for long Stories. Revisit after the spike if background transfer proves reliable.

### 11. Duplicate submission (#18)
- **Default:** As agreed. Button disabled after first tap; server dedupes on submission ID; retries and relaunches reuse the same ID. Easy to verify, hard to undo once data exists.

### 12. Partial or corrupt draft (#19)
- **Default:** On relaunch, validate each draft (checksum, playable header). If damaged but some segments play, offer the playable part as a draft with "Part of this Story couldn't be saved." If nothing plays, show "This recording couldn't be saved. Please record again." and delete it. Server rejects uploads whose checksum doesn't match and asks the client to re-send.
- **Alt:** Always keep damaged files for support recovery. Rejected: holds unusable family media on the device (P/B).

### 13. Permission revoked (#20)
- **Default:** Mid-recording: stop, keep captured segments as a draft. Finished drafts are untouched (no permission needed to review or upload). To record again, show a plain prompt with a link to Settings. Android "Only this time": re-ask on next recording.
- **Alt:** Discard on revoke. Simpler, breaks the promise.

### 14. App update with pending draft/upload (#21)
- **Default:** Store drafts by **relative path + manifest** (submission ID, segments, checksums, state) in app-private storage, never absolute paths. Migrations must preserve drafts; release QA includes #21. OTA updates must not change the draft format without a migration.
- **Alt:** None reasonable; this is a build rule.

### 15. Local retention and expiry (#23)
- **Default:** Delete local copy **as soon as the server confirms** the Story is created (checksum match). Discard and Record Again delete immediately. **Unsent drafts expire after 14 days on the device**, with a reminder on the Bookshelf from day 7 ("You have a Story waiting to be added"; kept alongside the 3-day expiry warning, decided by Jake, 2026-10-15). Only one active draft per Reader per Bookshelf (Record Again replaces it).
- **Alt A:** 30-day device expiry (matches A-05 recovery window; more storage held).
- **Alt B:** Never expire (most forgiving; holds sensitive media indefinitely).
- **Tradeoffs:** 14 days balances T with P/B. Tunable.

### 16. Server purge of incomplete uploads
- **Default:** Server deletes incomplete upload sessions and their chunks **7 days** after the last chunk received (storage lifecycle rule plus a daily sweep). The device keeps its copy until its own 14-day expiry, so a later retry starts a fresh session with the same submission ID. Incomplete chunks are never transcoded, thumbnailed, or put on a CDN. Purges are logged by ID only. Backups follow A-08.
- **Alt:** 24-hour server purge (stricter privacy, more re-uploads); 30 days (matches A-05 window, more storage).
- **Tradeoffs:** 7 days covers a weekend away without holding orphan media long.
- **Why device (14 days) and server (7 days) differ:** the server copy is partial chunks nobody can watch, so it should go quickly. The device copy is the Reader's whole recording and the only way to retry. Both are fixed schedules. Matches Garnet's A-08 7-day proposal. With Mux direct uploads, set the upload URL timeout to 7 days (Mux's maximum, as far as we know; confirm with the vendor) so the vendor also drops unfinished uploads.

## Approve all defaults?

| Item | Default | Easy to undo? |
|---|---|---|
| Core promise | Safe after Finish; best effort before | Yes (copy) |
| 1 Force-quit | Finished drafts survive; ~10 s segments; partial offered, never promised | Medium (segmenting is architecture) |
| 2 Interruption | Stop on background; partial = reviewable draft; Keep going/Review/Record Again | Yes |
| 3 Mic change | Keep recording, small note | Yes |
| 4 Pause/rotate | One Story; orientation locked at start | Yes |
| 5 Limits | 30 min, 720p, requested 10 Mbps (~75 MB/min video), warn at 25 | Raise yes, lower no |
| 6 Low storage | Pre-check, cap minutes, never auto-delete drafts | Yes |
| 7 Low power | No special handling | Yes |
| 8 Upload | Resumable, 8 MB chunks, 5 retries backoff, checksum | Medium (provider choice) |
| 9 Relaunch | Auto-resume once, then Try Again | Yes |
| 10 Background | "Keep the app open"; no "You can close the app" in MVP | Yes |
| 11 Duplicates | One Story/screen/notification per submission ID | No (data model) |
| 12 Corrupt | Validate; keep playable part; else delete with clear copy | Yes |
| 13 Permission | Stop, keep draft, Settings prompt | Yes |
| 14 App update | Relative paths + manifest; migration rule | Yes |
| 15 Local | Delete on confirm; drafts expire 14 days, reminder day 7 (kept with 3-day warning, decided by Jake, 2026-10-15) | Yes |
| 16 Server purge | Incomplete uploads purged 7 days after last chunk | Yes |
