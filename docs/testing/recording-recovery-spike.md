# Recording-recovery real-device spike checklist

**Reviewed:** 2026-10-07  
**Status:** Checklist for the milestone 3 spike; not yet run.  
**Owner:** Freya (privacy and media reliability), for Vivi to run on physical iOS and Android devices.  
**Feeds:** [A-06 Recording and upload recovery contract](../architecture/decision-register.md) (issue #11)  
**Sources:** [MVP product requirements](../design/product-requirements.md) (PRD), [Platform and architecture recommendation](../architecture/platform-recommendation.md) (Platform rec)

## Purpose

The PRD promises that a Reader's Story is not lost because an upload fails or the app is interrupted (PRD §3, principle 4). The Platform rec makes a real-device proof of that promise the gate before the full recorder or an upload service is chosen ("The main technical risk: keeping a recording safe"). This checklist turns that proof into repeatable runs, and its results should settle the open parts of A-06 (issue #11).

Rows whose expected behavior the docs do not yet define are marked **Needs decision (A-06)**. Run them anyway and record what happens; the results are the input to that decision. Do not treat the observed behavior as the product promise until A-06 is decided.

## Prerequisites

- **Development build, not Expo Go.** Camera and file modules need a development build (Platform rec, "Why Expo and React Native fit this product" and "Repository setup").
- **Capture and storage packages added.** `apps/app` now includes camera and file-system packages (PR #37); there is no upload package yet. Keep capture, the draft, and transfer behind the boundaries the Platform rec names (`MediaCapture`, `DraftStore`, `MediaUploader`) so the spike code can be replaced.
- **Server stub that counts Stories.** The backend is still open (A-04), but the spike must "verify that the server creates exactly one Story" (Platform rec, "The main technical risk"). A throwaway stub is enough if it logs, per idempotency key: upload sessions, Stories created, and Parent notifications sent.
- **Test accounts only.** Dedicated test accounts and a non-production storage bucket. No real Bookshelves or family accounts.
- **Devices.** At least one physical iPhone and one physical Android phone. Minimum OS versions are still open (A-07, issue #13), so record exactly what was used. If possible, include one older or nearly full device.
- **Orientation.** The app supports portrait and landscape (decision register, "Decisions already reflected in the product baseline"). Landscape is recommended for a Book Reading, never required (PRD §9.12), so run each scenario in portrait and repeat the important ones in landscape.

## Privacy rules for the spike

- Record only **consenting adult testers** or the **rear camera pointed at a test card**. Never record children, even in the background.
- Use **generated audio** (text-to-speech or tones) played near the device when a voice is needed.
- **No real family media** and no real names, photos, or contacts in Story details, test accounts, or screenshots. Use invented sample data (implementation tracking, "Where Entire fits").
- Screen recordings and screenshots for evidence should show only test data, with notifications and personal contacts hidden.
- **Clean up after every run:** delete local drafts on the device and the uploaded objects and Stories on the server, and note the cleanup in the run log.

## Evidence to capture per run

- Device model, OS version, app build ID, and network condition.
- Start and end times (ET).
- A screen recording of the app, including the exact copy shown to the Reader.
- For the draft, before and after the scenario: where it is (camera cache or app-managed storage), file size, duration, SHA-256 checksum, and whether it plays in review.
- From the server stub: upload session ID, idempotency key, Stories created, Parent notifications sent.
- Result: **Pass** / **Fail** / **Observed** (for Needs decision rows), plus notes.

## Scenarios

Status key: **Defined** means the docs set the expected result. **Partly defined** means the docs set part of it. **Needs decision (A-06)** means the docs do not set it yet.

| # | Scenario | Steps | Expected result (source) | Status |
|---|---|---|---|---|
| 1 | Baseline durable draft | Record about 30 seconds, finish, review. Force-quit, then relaunch. | The recording is copied out of the camera cache into app-managed storage before the draft counts as safe, and it can still be reviewed after relaunch (Platform rec, "The main technical risk" and "First milestone"). What the Reader is promised after a force-quit is still open (A-06). | Partly defined |
| 2 | Backgrounded mid-recording | While recording, go to the home screen or another app. Return after about 10 seconds, and again after about 5 minutes. | Keep the recording whenever possible; on return show **Your Story is still here.** (PRD §13, "Recording and upload"). Whether recording continues in the background or stops and keeps what was captured is not set. | Needs decision (A-06) |
| 3 | Screen lock mid-recording | Lock the phone while recording; unlock after about 30 seconds. | Same as #2; PRD §13 covers "similar event". | Partly defined |
| 4 | Phone call, alarm, or voice assistant | Receive a phone call or VoIP call, trigger an alarm, and invoke the voice assistant while recording. | Keep the recording whenever possible and show **Your Story is still here.** (PRD §13 names calls). Whether the partial recording becomes a draft the Reader can review is not set. | Partly defined |
| 5 | Notification banner | Send a notification to the device while recording. | Recording is not lost (PRD §13). | Defined |
| 6 | Headphone or Bluetooth change | Connect, then disconnect, a Bluetooth headset and a wired headset while recording. | Not in the docs. Record which microphone was used and whether the audio has gaps. | Needs decision (A-06) |
| 7 | Pause, switch camera, rotate | While recording: pause and resume, switch camera, rotate between portrait and landscape. | Pause and switch camera are required during recording (PRD §9.13); landscape is recommended, never required (PRD §9.12). Whether the result is one continuous Story recording is not stated; verify it. | Partly defined |
| 8 | Leave while recording | Try to leave the recording screen with the Android back gesture or button and with the in-app back action. | **You're still recording** warning, then a second **Discard this Story?** confirmation (PRD §9.13). | Defined |
| 9 | Force-quit mid-recording | Swipe the app away while recording; relaunch. | A-06 leaves force-quit open. The Platform rec says to test it separately and not promise recovery the OS does not provide ("The main technical risk"). Record what survives on disk and whether it plays. | Needs decision (A-06) |
| 10 | Force-quit after finishing, before upload | Finish and review, force-quit before tapping **Add to Bitsy's Bookshelf**, relaunch. | The draft survives and can be reviewed. The local recording is kept until the server confirms finalization (Platform rec, "A suitable initial architecture boundary", item 6). What the Reader is promised after a force-quit is still open (A-06). | Partly defined |
| 11 | OS memory-pressure kill | Background the app (with a draft, and separately mid-recording), then force OS reclaim: Android developer option "Don't keep activities"; on iOS, open several heavy apps. | A finished draft behaves as #10; an in-progress recording behaves as #9. | Partly defined |
| 12 | Low storage | Fill the device until it is nearly full. Start a recording; separately, finish one so the app must copy it into app-managed storage. | Not set. A-06 lists device storage loss as open; PRD §3 principle 4 says work must not be lost. Reader-facing copy is also needed. | Needs decision (A-06) |
| 13 | Low battery or power saving | Turn on iOS Low Power Mode or Android Battery Saver, then record and upload. Separately, let the battery die mid-recording and mid-upload. | Not set. Background work is deferred by the OS and is not immediate (Platform rec, "The main technical risk"). Treat battery death as #9 or #10. | Needs decision (A-06) |
| 14 | Airplane mode mid-upload | Start adding the Story; turn on airplane mode at about 30 to 60 percent. Turn it off and tap **Try Again**. | **Your Story is safe. ❤️** and **Try Again**. Retry resumes or retries the same submission and never sends the Reader back to the camera (PRD §9.15; PRD §13). | Defined |
| 15 | Flaky network mid-upload | Throttle the network, and switch between Wi-Fi and cellular during the upload. | Same as #14. Progress shown is the actual upload progress (PRD §9.15). Resumable or chunked transfer is used if the chosen storage supports it (Platform rec, "A suitable initial architecture boundary", item 6). Whether a retry resumes or restarts at 0 percent depends on the storage choice. | Partly defined |
| 16 | Upload after relaunch | Start the upload, force-quit mid-upload, relaunch. | The local recording is still kept and **Try Again** is available (Platform rec, item 6). Expo FileSystem has limits on restoring upload state after the app is terminated (Platform rec, "The main technical risk"). Whether the app retries automatically on relaunch is not set. | Needs decision (A-06) |
| 17 | Upload left in the background | Start the upload, background the app without killing it, wait several minutes, return. | Not set; background work is not guaranteed (Platform rec, "The main technical risk"). The UX reference image (`dist/assets/design/ux-reference.png`, screen 12) says "You can close the app. We'll notify you when it's ready." The docs do not back that promise, and PRD §12 does not require a Reader notification. | Needs decision (A-06) |
| 18 | Duplicate submission | Double-tap **Add to Bitsy's Bookshelf**. Separately, cut the network right after the last part is sent but before the server replies, then retry; also retry after a relaunch. | Exactly one Story, one success screen, and one Parent notification (PRD §10.7; PRD §12; Platform rec, "The main technical risk" and item 6; A-01). | Defined |
| 19 | Partial or corrupt draft | Force-quit while the recording is being copied out of the camera cache, or truncate a draft with a debug tool; relaunch. Compare local and server checksums after a later upload. | Not set: what the Reader sees and whether the draft is kept or discarded. | Needs decision (A-06) |
| 20 | Permission revoked mid-session | With a recording in progress, and separately with a finished draft, background the app and turn off camera or microphone permission in Settings. On Android, also test "Only this time". Return to the app. | Not set. PRD §3 principle 4 says finished work must not be lost. | Needs decision (A-06) |
| 21 | App update with a pending draft or upload | With a draft waiting and separately a failed upload, install a newer store or TestFlight build, then repeat with an over-the-air update. | Not set. Watch for drafts that point at old file locations after an update. | Needs decision (A-06) |
| 22 | Long recordings | Record about 5, 15, 30, and 60 minutes. Measure file size, copy time, upload time, memory, and battery use. | Limits are open (A-06; PRD §16, item 7: any limit needs a clear Reader-facing explanation). These numbers feed that decision. | Needs decision (A-06) |
| 23 | Cleanup of discarded and finished recordings | Discard a recording; use **Record Again**; complete an upload. Check device storage after each. | Discard and **Record Again** remove the old recording and must not create a clutter of drafts (PRD §9.13; PRD §9.14). How long the local copy stays after the server confirms is not set (A-06, "acceptable local retention"). | Partly defined |
| 24 | Draft expiry warning and sweep | With synthetic drafts (adjust createdAt with a debug tool): one at 7 days old (and one with its day-7 reminder dismissed, aged to 11 days); one at 11, 12, and 13 days old; one past 14 days; a restored draft past 14 days; the pending take past 14 days; a draft past 14 days touched under 10 minutes ago. Open the Bookshelf as the owning Reader, then as a Parent. | Owning Reader sees "This draft expires in 3 days" / "in 2 days" / "expires tomorrow" with **Keep working** opening the draft; Parent sees no banner. A 7-day-old draft shows the day-7 reminder “You have a Story waiting to be added”; at 11+ days the 3-day warning shows even if that reminder was dismissed (day-7 reminder decided by Jake, 2026-10-15). The past-14-day ordinary draft is removed via the tombstone path; the restored draft, pending take, and recently touched draft remain (A-06, Jake, 2026-10-15; [behavior spec](../plan/decisions.md#a-06-draft-expiry-behavior-spec)). | Defined |
| 25 | Story title default and backup stripping | Create synthetic drafts: a Book Reading with no title, a Personal Story with a prompt and no title, a Personal Story with neither, one with a 60-character title, and a finished Story with a title. Also type a 61+ character title and one with leading/trailing spaces, and one that is only spaces. Corrupt the primary manifest so the app restores from the recovery backup; relaunch. | Defaults show the Book title, the prompt, and “Untitled Story”. Input stops at 60 characters and is trimmed; an all-space title counts as no title and uses the Book title/prompt fallback, not “Untitled Story”, when one exists. The recovery backup contains no title text; the titled draft and Story restore with no title and show their defaults (Freya, 2026-10-16). | Defined |
| 26 | Recipient Bookshelf picks survive recovery | With a synthetic Reader on three Bookshelves, start recording from one, pick two at review, then force-quit before adding. Relaunch; repeat with the primary manifest corrupted so the backup is used. Separately, remove the Reader from one picked Bookshelf before relaunch. | Picks restore exactly (backup too). A Bookshelf the Reader lost access to is dropped; if none remain, the Reader must pick again. Nothing is linked until **Add**; then the Story is linked once to each pick, with no duplicate media (P-09, Jake, 2026-10-17). | Defined |

## Open decisions this spike feeds

These belong to A-06 (issue #11). Garnet records the final decisions in the decision register.

1. **Limits:** maximum Story length, file size, and quality, and the Reader-facing explanation (A-06; PRD §16, item 7). Use #22 results.
2. **Force-quit promise:** what, if anything, the Reader is promised after a force-quit, memory kill, or battery death mid-recording (#9, #11, #13).
3. **Interruption promise:** whether a partial recording after backgrounding, a call, or a lock becomes a reviewable draft (#2 to #4).
4. **Auto-retry on relaunch:** whether a failed or interrupted upload restarts by itself or waits for **Try Again** (#16).
5. **Background upload:** whether the app can say "You can close the app", as the UX reference image does, or must ask the Reader to keep it open (#17).
6. **Low storage, revoked permission, and app update:** the behavior and copy for #12, #20, and #21.
7. **Corrupt drafts and local retention:** what happens to a damaged draft (#19), and how long a draft stays on the device after the server confirms (#23).

After the spike, record the results and update the decision register before choosing a production upload service (implementation tracking, "Suggested first issue set"). If the Expo path cannot meet the recovery bar, assess a native transfer module or media SDK (Platform rec, "The main technical risk").
