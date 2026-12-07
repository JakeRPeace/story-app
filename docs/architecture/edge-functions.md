# Supabase Edge Function contracts

This page is a quick map of the repository's HTTP functions. The implementation
and SQL migrations remain authoritative; use this page to find the caller,
authorization boundary, and expected request shape. All endpoints accept `POST`
(and CORS preflight `OPTIONS`). Function-specific `verify_jwt` settings are in
[`supabase/config.toml`](../../supabase/config.toml).

| Function | Caller and authorization | Request | Successful response |
|---|---|---|---|
| `reader-invitations` | Signed-in Parent; caller is verified with Auth, ownership is checked in RLS/RPCs, and service-role operations are server-only. Gateway JWT verification is on. | `{ "action": "list", "bookshelfId": "<UUID>" }`, `send` with email/display name/Bookshelf IDs, `create_link` with one Bookshelf ID, or `cancel`, `resend`, `remove`, `accept`, or `decline` with the relevant invitation/Reader IDs or invitation token. | `{ "readers": [...] }` for list; `{ "ok": true, "inviteUrl": "https://…/auth/callback#token=…" }` for `create_link`; `{ "ok": true, ... }` for other mutations. Invitation tokens and email-provider credentials stay server-side. Email invitations still require the invited confirmed address. A link invitation can be accepted by any other confirmed account. |
| `reader-invitation-preview` | Public landing page. Gateway JWT verification is off. The token is posted in JSON and is never read from the URL. | `{ "token": "<64 hex chars>" }` | `{ "valid": false }` or, for a live link only, `{ "valid": true, "inviterName": "…", "childName": "…", "childPhotoUrl": "…" }`. Email invitations do not reveal a child. |
| `mux-upload` | Signed-in app session; server checks the active reservation and Bookshelf access. Gateway JWT verification is on. | `{ "storyId": "<reservation UUID>", "bookshelfId": "<UUID>", "bookshelfIds"?: ["<UUID>"], "storyTitle"?: "...", "storyType"?: "book-reading" \| "personal", "bookTitle"?: "..." \| null, "author"?: "..." \| null, "prompt"?: "..." \| null, "segmentCount"?: 1-20, "segmentIndex"?: 0..segmentCount-1 }` | `{ "uploadId": "...", "url": "..." }` (201) or, when Mux already has that upload's asset, `{ "uploadId": "...", "assetId": "..." }` |
| `mux-upload-status` | Signed-in uploading Reader; status is scoped to the caller. Gateway JWT verification is on. | `{ "storyId": "<reservation UUID>" }` | `{ "status": "waiting" | "processing" | "errored" }`, or when ready `{ "status": "ready", "storyId": "...", "linkedBookshelfIds": ["..."] }` |
| `mux-playback-token` | Signed-in user with Story visibility through RLS. Gateway JWT verification is on. | `{ "storyId": "<UUID>" }` | `{ "source": "<short-lived signed HLS URL>", "expiresAt": <epoch ms> }` for a single-asset Story, or `{ "sources": ["<signed HLS URL>", ...], "expiresAt": <epoch ms> }` (play order, one per segment) for a multi-segment Story |
| `mux-webhook` | Mux webhook signature over the raw body. Gateway JWT verification is off so Mux can call it. | Mux `video.asset.ready` or `video.asset.errored` event | `{ "received": true }` after handling or safely ignoring a duplicate/irrelevant event |
| `story-cleanup` delete | Signed-in app session; the function validates the user and delegates authorization to `request_story_deletion`. Gateway JWT verification is off because the same function also receives cron sweeps. | `{ "action": "delete", "storyId": "<UUID>" }` | `{ "status": "scheduled" | "in_progress", "purgeAfter": "<ISO timestamp>" }` |
| `story-cleanup` sweep | Scheduler secret in `x-story-cleanup-cron-secret`, compared in constant time. No bearer service-role shortcut. | `{ "action": "sweep" }` | `{ "status": "swept", "deleted": 0, "pending": 0, "abandoned": 0, "purged": 0 }` (counts vary). The same sweep also deletes queued `child-photos` objects. |
| `story-prompts` | Signed-in app session; caller is verified with Auth. Shared per-user limits (10 requests / 60 seconds and 40 / 24 hours) are in `consume_story_prompt_quota` (migration `0024_story_prompt_quota.sql`, with deleted and banned accounts left out of the count in `0025_story_prompt_quota_inactive.sql`; RLS forced, no client policies). Gateway JWT verification is on. Requires `STORY_PROMPTS_ENABLED=on`, `GEMINI_PAID_TIER=true`, and `GEMINI_API_KEY`. | `{ "theme": "memories" \| "bedtime" \| "playful" \| "traditions" \| "encouragement", "topic"?: "<up to 80 letters, numbers, or basic punctuation; no names or contact details>" }` | `{ "ideas": [{ "prompt": "...", "talkingPoints": ["...", "..."] }] }` generated via the Gemini Interactions API (`gemini-4-hydrogen`, `store: false`, explicit safety settings, at most 1024 output tokens). |

## Operational notes

- `story-prompts` sends Google Gemini the chosen theme and an optional topic word only. It does not send names, ages, photos, or account ids. The interaction sets `store: false`. Paid Gemini terms still allow transient processing in any country, which Jake accepted on 2026-12-06 as an exception to the A-08 US-only default. `store: false` does not promise that Google keeps nothing: safety checks may retain the topic briefly. Parents should not type names. Model text that contains contact details, links, or inappropriate wording is dropped before it is returned. The function stays off unless `GEMINI_PAID_TIER` is exactly `true`, and the Gemini API key stays on the server.
- Mux upload is available only when both the app and server switches are on,
  required server credentials are configured, and the request targets the
  allowlisted hosted preview project. Keep both switches off outside a synthetic
  preview exercise.
- `reader-invitations` is authenticated and Parent-scoped. Invitation links
  carry a random capability token; only its hash is used for membership checks,
  and resend tokens are encrypted at rest with a server-only key while staged.
  The callback removes the token from its route/history after capture. A valid,
  confirmed account email must match the invited address before accepting or
  declining. Do not log request bodies or auth/invitation URLs.
- Reader invitations are not ready for hosted use until the migration is
  reviewed/applied, the function is deployed, Resend and Supabase Auth SMTP are
  configured, and callback URLs match the exact allowed origin. See
  [`supabase/README.md`](../../supabase/README.md); no email is sent by local
  code review.
- `mux-upload` reads `MUX_UPLOAD_ALLOWED_PROJECT_REFS` (comma-separated; default
  the current hosted project, empty fails closed) and `MUX_TEST_MODE` (test-mode
  assets unless exactly `off`). `MUX_UPLOAD_ALLOWED_ORIGIN` applies to the Mux
  functions and `story-cleanup`, which also accepts `STORY_CLEANUP_ALLOWED_ORIGIN`.
- `mux-upload` accepts the optional Book/Personal selection (`storyType`,
  `bookTitle`, `author`, `prompt`) as strings or null; other types, an unknown
  `storyType`, values over 1000 characters, and any other key (such as a cover
  URL or note) return 400. It forwards them to `prepare_mux_story_upload` only
  when present, and the database normalizes them (migration 0019, which must be
  applied before a client sends them). The first prepared selection wins.
- A ready asset longer than 30 minutes is recorded as errored through
  `fail_mux_story_upload` and acknowledged with 200.
- Multi-segment Stories (migration 0020, which must be applied before any function
  or client below is deployed). `mux-upload` takes `segmentCount` and `segmentIndex`
  together (both or neither; integers, count 1-20, index below the count; anything
  else is 400). Each segment gets its own Mux direct upload, created idempotently
  per Story and index (`Idempotency-Key: story-upload-<storyId>-seg-<index>`) with
  passthrough `<storyId>:<index>`, and bound in the service-only
  `story_mux_segments` table. A repeat request returns the same upload, or
  `assetId` once Mux has the asset, so a client retry re-sends only missing
  segments; a failed segment gets one deterministic replacement. Requests without
  the two fields behave as before, with the bare `<storyId>` passthrough.
- `mux-webhook` accepts both passthrough shapes. A bare Story id calls the
  single-asset path; `<storyId>:<index>` passes `target_segment_index` and the
  asset duration. Finalization marks one segment ready; the Story and its
  Bookshelf links are created in one transaction only when every segment is ready
  and the summed duration is at most 30 minutes. Any errored segment, or a longer
  sum, marks the whole upload errored. `mux-upload-status` reports that aggregate
  (`ready` only when the Story is published).
- `mux-playback-token` authorizes the Story once under the caller's RLS, then signs
  each segment with the same 45 minute TTL and claims. A multi-segment Story
  returns only `sources` (no partial `source`), so an old client fails visibly
  instead of playing the first segment alone.
- `story-cleanup` removes every Mux asset of a Story: the legacy single asset and
  each segment's upload and asset (cancelling uploads that never completed), plus
  any asset whose passthrough is the Story id or starts with `<storyId>:`. A failed
  delete leaves the deletion row retryable, as before. An abandoned or errored
  multi-segment upload is cleaned by the existing reservation-expiry sweep
  (`private.enqueue_expired_story_uploads` queues it, `story-cleanup` removes the
  assets, `finish_story_deletion` drops the reservation and its segment rows); no
  new scheduled job is needed.
- The webhook verifies Mux's signature before processing. `mux-webhook` and
  `story-cleanup` deliberately set `verify_jwt = false`; their handlers enforce
  their own event-signature, user-token, or scheduler-secret checks.
  `reader-invitation-preview` also sets `verify_jwt = false` because the web
  landing page has no user session. It accepts only a POST body token, hashes
  it, and returns child details only for a live link invitation.
- The playback response contains a signed URL. Do not log, persist, or include
  it in bug reports. The Player requests a new token when needed.
- The sweep is an operator-scheduled job. Migration 0008 does not enable
  `pg_cron`/`pg_net` or create a schedule. See the deployment and scheduling
  runbook in [`supabase/README.md`](../../supabase/README.md).
- Error responses intentionally use generic messages and avoid returning
  credentials, provider URLs, titles, or notes. See handler tests next to each
  function for edge cases and exact status behavior.
