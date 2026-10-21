# Supabase Edge Function contracts

This page is a quick map of the repository's HTTP functions. The implementation
and SQL migrations remain authoritative; use this page to find the caller,
authorization boundary, and expected request shape. All endpoints accept `POST`
(and CORS preflight `OPTIONS`). Function-specific `verify_jwt` settings are in
[`supabase/config.toml`](../../supabase/config.toml).

| Function | Caller and authorization | Request | Successful response |
|---|---|---|---|
| `mux-upload` | Signed-in app session; server checks the active reservation and Bookshelf access. Gateway JWT verification is on. | `{ "storyId": "<reservation UUID>", "bookshelfId": "<UUID>", "bookshelfIds"?: ["<UUID>"], "storyTitle"?: "..." }` | `{ "uploadId": "...", "assetId": "..." }` |
| `mux-upload-status` | Signed-in uploading Reader; status is scoped to the caller. Gateway JWT verification is on. | `{ "storyId": "<reservation UUID>" }` | `{ "status": "waiting" | "processing" | "errored" }`, or when ready `{ "status": "ready", "storyId": "...", "linkedBookshelfIds": ["..."] }` |
| `mux-playback-token` | Signed-in user with Story visibility through RLS. Gateway JWT verification is on. | `{ "storyId": "<UUID>" }` | `{ "source": "<short-lived signed HLS URL>", "expiresAt": "<ISO timestamp>" }` |
| `mux-webhook` | Mux webhook signature over the raw body. Gateway JWT verification is off so Mux can call it. | Mux `video.asset.ready` or `video.asset.errored` event | `{ "received": true }` after handling or safely ignoring a duplicate/irrelevant event |
| `story-cleanup` delete | Signed-in app session; the function validates the user and delegates authorization to `request_story_deletion`. Gateway JWT verification is off because the same function also receives cron sweeps. | `{ "action": "delete", "storyId": "<UUID>" }` | `{ "status": "scheduled" | "in_progress", "purgeAfter": "<ISO timestamp>" }` |
| `story-cleanup` sweep | Scheduler secret in `x-story-cleanup-cron-secret`, compared in constant time. No bearer service-role shortcut. | `{ "action": "sweep" }` | `{ "status": "swept", "deleted": 0, "pending": 0, "abandoned": 0, "purged": 0 }` (counts vary) |

## Operational notes

- Mux upload is available only when both the app and server switches are on,
  required server credentials are configured, and the request targets the
  allowlisted hosted preview project. Keep both switches off outside a synthetic
  preview exercise.
- The webhook verifies Mux's signature before processing. `mux-webhook` and
  `story-cleanup` deliberately set `verify_jwt = false`; their handlers enforce
  their own event-signature, user-token, or scheduler-secret checks.
- The playback response contains a signed URL. Do not log, persist, or include
  it in bug reports. The Player requests a new token when needed.
- The sweep is an operator-scheduled job. Migration 0008 does not enable
  `pg_cron`/`pg_net` or create a schedule. See the deployment and scheduling
  runbook in [`supabase/README.md`](../../supabase/README.md).
- Error responses intentionally use generic messages and avoid returning
  credentials, provider URLs, titles, or notes. See handler tests next to each
  function for edge cases and exact status behavior.
