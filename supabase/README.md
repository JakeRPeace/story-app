# Supabase dev preview

Roadmap 4's synthetic dev preview can upload the bundled sample clip to private
Storage, publish its metadata through the Supabase StoryRepository, and read it
from another authorized preview session. Camera recordings stay local. Hosted
Storytime is project `rpnvfmdaceodbcvysdra`. Deployment records below are dated;
the 2026-10-19 local review did not verify its current schema or deployed functions.
Compare actual history with every migration through `0020_mux_story_segments.sql`
before any rollout. See
[the readiness checklist](../docs/operations/production-readiness.md) and the
[Edge Function contract map](../docs/architecture/edge-functions.md).
Real family media remains gated by Freya/A-08; production builds remain blocked.

## App configuration

Copy `apps/app/.env.example` to `apps/app/.env.local` for local development.
Environment files are ignored at the repository and app levels except for the
checked-in `.env.example` template. Map the dashboard's public `SUPABASE_URL`
and `SUPABASE_PUBLISHABLE_KEY` to `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. The URL reader strips trailing slashes
and a copied `/rest/v1` suffix. `EXPO_PUBLIC_SUPABASE_ANON_KEY` is a compatibility
fallback when the publishable key is absent. The template shows
`https://rpnvfmdaceodbcvysdra.supabase.co` and a placeholder key.
No service-role key or Mux credential belongs in app code, app env files, EAS
client configuration, or the repository. Mux secrets are server environment
values read only by the Edge Function through `Deno.env.get(...)`.

Defaults are `EXPO_PUBLIC_AUTH_PROVIDER=local` and
`EXPO_PUBLIC_STORY_REPOSITORY=local`. Supabase auth and repository selection
are enabled only in `__DEV__` or when app config marks the committed internal
EAS `preview` profile. That profile selects both Supabase providers and pins
`EXPO_PUBLIC_AUTH_REDIRECT_URL=https://story.peaces.lol/auth/callback`.
For a local development build, explicitly select both providers as `supabase`.
Library, Bookshelf, recorder, and Player await remote reads via `useAppStories`;
local drafts retain their recovery behavior. Sign-out clears the remote view,
and cloud errors never fall back to fixtures. The Library provides create-account
and sign-in magic links in the internal preview. New accounts complete a private
profile before creating their first Child and Bookshelf. Roles come from active
Bookshelf membership and ownership, never user metadata. Profile and Child avatars
use bundled garden symbols; this setup flow does not upload family photos.

`EXPO_PUBLIC_MUX_UPLOAD=off` is the default, including in the preview profile.
Production still pins `FAMILY_STORY_HOSTED_GATE=closed`; dashboard environment
variables cannot override the committed production build gate.
`EXPO_PUBLIC_READERS=off` is the default; set it to `on` to enable the Readers
screens in a development build.

## Magic-link redirect setup

The app scheme is `com.alipeace.familystory`. The default callback path is
`/auth/callback`; the Expo Router route exchanges the PKCE code and then returns
to the app. Cold starts and warm links are handled by Expo Router. The Supabase
client disables automatic URL exchange so this route is the only code-exchange
handler.

Native Supabase sessions use `expo-secure-store`; values larger than 2048 UTF-8
bytes emit a value-free warning and are persisted in chunks. Web continues to
use AsyncStorage (browser localStorage), which any script running on the page
can read; treat web sessions as XSS-exposed. Remote auth is dev/preview-only.

Hosted Storytime's existing allowlist is exactly
`https://story.peaces.lol/auth/callback`, which is the plain web callback that
Reader invitation sign-in links use. Adding the native callback
`com.alipeace.familystory://auth/callback` to hosted Auth `Redirect URLs` is an
operator decision required only before native sign-in is tested against hosted;
it has not been changed.

For a separate local development project, also allow these exact web callbacks
for local development, without wildcards:

- `http://127.0.0.1:8081/auth/callback`
- `http://localhost:8081/auth/callback`
- `https://<EXPO_PUBLIC_AUTH_LINK_HOST>/auth/callback` (only when that exact host is configured)

The native URL is stable in a development or production build with the
configured scheme. Expo Go generates a different, unstable URL, so keep its
default auth provider local. `EXPO_PUBLIC_AUTH_REDIRECT_URL` is an optional
public override, but the app accepts only the app-scheme callback, the local
development callback, or the exact configured HTTPS callback. Do not copy the
placeholder in `.env.example` into Supabase settings.

Set `EXPO_PUBLIC_AUTH_LINK_HOST` to a bare hostname with no scheme, port, path,
credentials, or wildcard. `app.config.ts` then sets iOS
`associatedDomains = ["applinks:<host>"]` and an Android verified HTTPS intent
filter scoped to `/auth/callback`. When the variable is unset, the app omits
both domain-link configurations. No domain is configured in this repository.

Before Universal Links / App Links can be verified, host these exact files for
the configured host:

- `https://<EXPO_PUBLIC_AUTH_LINK_HOST>/.well-known/apple-app-site-association`
  - Serve JSON with `Content-Type: application/json`, no file extension.
  - Set `appID` to `<APPLE_TEAM_ID>.com.alipeace.familystory`.
  - Set `paths` to exactly `["/auth/callback"]`.
  - Its `applinks.details` entry should have the shape:
    `{"appID":"<APPLE_TEAM_ID>.com.alipeace.familystory","paths":["/auth/callback"]}`.
- `https://<EXPO_PUBLIC_AUTH_LINK_HOST>/.well-known/assetlinks.json`
  - Serve the Android Digital Asset Links JSON for package name
    `com.alipeace.familystory` (from app config).
  - Replace `<RELEASE_SHA256_CERT_FINGERPRINT>` with the release signing
    certificate fingerprint.
  - The target must use namespace `android_app`, relation
    `delegate_permission/common.handle_all_urls`, and the configured package
    name and fingerprint.

The hosted-project gate is not met until the real domain, Apple Team ID,
Android signing fingerprint, both hosted association files, exact Supabase
redirect allowlist entries, and physical-device link verification are complete.
The custom URI scheme remains available as a callback path; it does not verify
Universal Links or App Links.

## Database boundary

`migrations/0001_init.sql` defines Bookshelves, contextual memberships, Stories,
Story-to-Bookshelf links, and a metadata-only recordings table. All public tables
enable and force RLS. Authenticated clients can read Bookshelves,
membership rows visible to the caller, visible Stories, and authorized
Story-to-Bookshelf links. Readers see only Stories they created on active
Bookshelves; Parents can see Stories on their Bookshelves. The membership policy
lets a Reader see their own membership and Parent membership rows on an active
Bookshelf; pending and removed Readers can see their own status row but cannot
read that Bookshelf or its Stories. Parent reads of Reader membership rows are
deferred, matching the current migration policy.
The `recordings` table still has no client grant or policy. Migration 0004
allows only owning active Readers to update Story titles; 0005 adds the Book
title fallback. Migration 0006 adds narrowly granted upload reservations and
publication through caller/RLS-enforced `begin_story_upload` and
`publish_story_upload` functions. Other writes remain unavailable. Reader
Migration 0012 adds private `profiles` and `children` rows with contextual
Reader-profile and Child visibility. Parent setup stores a display name and an
optional bundled avatar key, not uploaded family photos. Remote Story attribution
uses the profile display name when RLS allows it and falls back to “someone
special.” Book covers remain absent. New preview recordings are Personal Stories,
matching the current local draft metadata contract.

Migration 0006 creates the private `story-media` bucket (`public=false`, MP4
only, 50 MiB per object). Its id-only paths are
`<bookshelf_id>/<server_story_id>/<ordered_index>.mp4`. An active Reader or
owning Parent may insert/update/delete their objects; reads require active Bookshelf access
and the existing Parent/own-Story visibility rule. Pending media is readable
only by its owning Reader. Restrictive policies prevent unrelated broad Storage
policies from opening this bucket, including for anon.

One reservation per active recorder/local submission keeps retries on the same server
id and retains its single Mux upload binding. Reservations expire after 24 hours;
expired reservations cannot accept media writes or publication. Stories contain
1–20 ordered segments, checked by the client, publication RPC, and table constraint
(legacy metadata-only Stories may have null `media_paths`).
Migration 0008 replaces `private.cleanup_expired_story_uploads()` with a
server-only enqueue operation for expired, unpublished reservations. It keeps
the reservation row until cloud bytes are removed. The `story-cleanup` Edge
Function removes queued Storage objects and Mux assets before calling the
service-only finish function to remove Story and reservation metadata.
Publication checks every ordered object and atomically inserts the Story
and Bookshelf link. Only after finalization succeeds does the client discard
the local draft using its existing cleanup contract. A lost successful response
is safe to retry without overwriting published media. Titles stay in the
RLS-protected Story row; listener notes stay local. Object paths and vendor metadata contain
ids only. Signed playback URLs are issued on Player open/refresh for 300 seconds
and are never persisted. The Player re-signs expired URLs, automatically retries
signing once on a playback error, and always re-signs on Try Again. Use short
synthetic clips; resumable transfer remains deferred. A-05 cloud deletion is
implemented in migration 0008 and `functions/story-cleanup`; hosted rollout and
operational verification remain pending.

Storage remains the default provider. Mux is a separate synthetic-preview path
that requires both `EXPO_PUBLIC_MUX_UPLOAD=on` and the server-side
`MUX_UPLOAD_ENABLED=on`; both remain off by default. Missing credentials or an
off server switch returns 501. The server allowlists only hosted Storytime's
project ref, `rpnvfmdaceodbcvysdra`; another project receives 403. It validates
the caller and its recordable reservation under RLS, requests only
`playback_policies: ["signed"]`, uses Mux test mode with a 3600-second upload
timeout, and sends only the Story UUID in passthrough. Creation uses
`Idempotency-Key: story-upload-<reservation_id>`. Retries reuse the reservation;
errored, timed-out, or cancelled uploads receive one deterministic replacement.
The service-role key is used only by Edge Functions and never shipped to the
app. Upload/playback URLs and signed tokens are never persisted.

Migration `0013_mux_finalization.sql` adds the media provider, server-owned
upload status, frozen target Bookshelves/title, webhook event deduplication,
and service-only finalization/failure RPCs. It runs after migrations 0011
(Parent recording) and 0012 (Parent setup). `functions/mux-webhook` verifies
the raw request signature and handles signed `video.asset.ready` and
`video.asset.errored` events. A ready asset publishes one Story only after
passthrough, signed playback ID, duration, and current recordable Bookshelf
access checks pass. The authenticated `functions/mux-upload-status` endpoint
lets the uploading Parent or Reader wait for publication. The authenticated
`functions/mux-playback-token` endpoint checks Story visibility under caller
RLS, then signs a short-lived playback token on the server.

By default the app's Mux path accepts only the bundled **Use sample clip** asset
as one MP4, and camera recordings remain on the device. With
`EXPO_PUBLIC_CAMERA_UPLOAD=on` as well, a camera recording that is a single file
(up to the recorder's 30 minute budget, about 2.3 GB) is streamed from disk to the
Mux direct-upload URL with a native binary PUT, without loading it into memory;
the app then waits up to 20 minutes for Mux to process it (3 minutes for the
sample). A recording with several segments (after a pause or interruption, up to 20
and 30 minutes in total) is sent the same way, one Mux asset per segment, one after
another; the Story is published only when every segment is ready (migration
`0020_mux_story_segments.sql`) and plays back in order. Each segment and their sum
are bounded by the recorder's 30 minute budget before anything is reserved. With
the Mux switch off, segments still use Storage, each at most 50 MiB. Migration
`0019_mux_story_selection.sql`
stores the Book Reading / Personal selection on the reservation so the
webhook-finalized Story carries it; cover URLs and notes never leave the device. On web, the
Player uses `hls.js` where Media Source Extensions are needed and native HLS
where the browser supports it. Local mocked tests do not verify hosted RLS,
account configuration, or the browser/device matrix.

Configure these as Edge Function secrets only when intentionally running the
synthetic Mux preview:

- `MUX_UPLOAD_ENABLED=on`, `MUX_TOKEN_ID`, and `MUX_TOKEN_SECRET` for upload and
  cleanup.
- `MUX_WEBHOOK_SIGNING_SECRET` for `mux-webhook`; configure Mux to send
  `video.asset.ready` and `video.asset.errored` to
  `https://rpnvfmdaceodbcvysdra.supabase.co/functions/v1/mux-webhook`.
- `MUX_SIGNING_KEY_ID` and `MUX_SIGNING_PRIVATE_KEY` for signed playback.
- `MUX_UPLOAD_ALLOWED_ORIGIN` defaults to `https://story.peaces.lol`. Local
  development can set its exact origin (for example `http://localhost:8082`)
  in local Edge Function secrets only; the Mux upload CORS origin must match.
  `mux-upload`, `mux-upload-status`, `mux-playback-token` and (as a fallback)
  `story-cleanup` honour it; `story-cleanup` also accepts its own
  `STORY_CLEANUP_ALLOWED_ORIGIN`, which takes precedence.
- `MUX_UPLOAD_ALLOWED_PROJECT_REFS` (comma-separated project refs) limits which
  Supabase project `mux-upload` serves. Unset defaults to `rpnvfmdaceodbcvysdra`;
  an explicitly empty value rejects every project.
- `MUX_TEST_MODE`: Mux assets are created in test mode (watermarked, 10 s cap,
  deleted after 24 h) unless this is exactly `off`. Set `off` for real uploads.
- `SUPABASE_SERVICE_ROLE_KEY` for server-only database operations. Never expose
  it through an `EXPO_PUBLIC_*` variable.

No vendor keys are committed; keep both switches off by default. See the
[Mux direct upload API](https://www.mux.com/docs/api-reference/video/direct-uploads/create-direct-upload),
[webhook guide](https://www.mux.com/docs/core/listen-for-webhooks), and
[secure playback guide](https://www.mux.com/docs/guides/secure-video-playback).

## Reader invitation preview

Reader invitation persistence and the authenticated `reader-invitations` Edge
Function landed in merged PR #71. The hardening in draft PR #75 adds migration
0015 and updates the function. The hosted flow remains unavailable until
migration 0015 is applied and the hardened function is deployed. Use synthetic
recipients and data only.

Configure these names as Edge Function settings/secrets only, never as app
environment variables:

- `READER_INVITATION_RESEND_API_KEY`
- `READER_INVITATION_EMAIL_FROM` (verified sender; its display name must never
  contain a child or Bookshelf name, because the email goes out before acceptance)
- `READER_INVITATION_REDIRECT_URL=https://story.peaces.lol/auth/callback`
- `READER_INVITATION_ALLOWED_ORIGIN=https://story.peaces.lol`
- `READER_INVITATION_RECIPIENT_ALLOWLIST` (comma-separated exact addresses and
  `*@domain` patterns; domain matching is exact and case-insensitive)
- `READER_INVITATION_ALLOWED_PROJECT_REFS` (comma-separated project refs)
- `READER_INVITATION_TOKEN_ENCRYPTION_KEY` (stable random 32-byte key encoded
  as 64 hexadecimal characters or base64)
- `READER_INVITATION_RECIPIENT_HMAC_KEY` (stable secret of at least 32 random
  bytes encoded as 64 hexadecimal characters or base64; generate hex with
  `openssl rand -hex 32`. Rotation resets recipient rate-limit history.)
- `SUPABASE_SERVICE_ROLE_KEY` is supplied by the Supabase Edge Function runtime.

Keep `READER_INVITATION_RECIPIENT_HMAC_KEY` secret and stable. The function
normalizes recipient addresses and computes a keyed HMAC before calling SQL;
the send-event ledger stores this pseudonymous HMAC rather than an address.

The recipient allowlist is checked before an invitation row is created and
again on resend against the email stored on that invitation. An unset or empty
allowlist blocks every recipient. A blocked recipient returns `403
RECIPIENT_NOT_ALLOWED`; logs must not contain PII. For the hosted preview, use
`*@resend.dev` plus named team test inboxes (configured privately); Resend
rejects `example.com` addresses. For local accept-flow testing, use the local
Supabase mail catcher (Inbucket/Mailpit web UI, CLI default
`http://127.0.0.1:54324`) instead of real email.
Real test-inbox addresses live only in the server
`READER_INVITATION_RECIPIENT_ALLOWLIST` setting, never in the repo, docs or tests.

`READER_INVITATION_ALLOWED_PROJECT_REFS` replaces the hard-coded project-ref
guard. It accepts comma-separated refs and fails closed when unset. Set it to
the hosted project's ref for hosted deployment. Including `local` additionally
allows `http://kong:8000`, `http://127.0.0.1:54321`, and
`http://localhost:54321`.

The Parent's invitation message is sent through
`supabase/functions/reader-invitations/email-sender.ts`; Supabase Auth handles
the separate sign-in email. The sender interface returns `sent`, `not_sent`,
or `uncertain`, and sends the `Idempotency-Key`
`reader-invitation/<invitationId>/<stagedCreatedAtEpochMs>` for resends; the
staged batch creation time alone identifies the key. Creates use
`reader-invitation/<invitationId>/send`. An exact duplicate returns Resend's
original 2xx response. Resend 409 means `invalid_idempotent_request` (the key
was reused with a different payload) or `concurrent_idempotent_requests` (the
same key is still in progress), so it is uncertain: the batch is neither
discarded nor released, and the handler uses its “couldn't confirm” response.
Definite provider 4xx responses other than 408 and 409, including 429, count as
`not_sent`: a new resend batch is discarded and a reused retry is released.
Network errors, timeouts, 408, 409 and 5xx responses are uncertain and retain
the staged send. Resend is the current
implementation; Jake's provider choice remains pending. The provider integration
is isolated to `email-sender.ts`.

The `READER_INVITATION_TOKEN_ENCRYPTION_KEY` and
`READER_INVITATION_RECIPIENT_HMAC_KEY` are read by `readReaderInvitationEnv`
and passed through `index.ts`; an index-level test enforces that passthrough.
The database stores active invitation token hashes. Staged resend ciphertext is
AES-GCM encrypted with the invitation id as `additionalData`, and is cleared
when promoted, declined, cancelled, accepted, or expired. A definite provider
rejection discards ciphertext only for a newly staged batch; for a reused stage
it releases only the send, retaining ciphertext until promotion, cancellation,
or expiry. Keep the key stable while a resend is staged.

Invitation links carry the token in the fragment, for example
`/auth/callback#token=…`. Fragments are not sent to servers or included in
access logs. On web, `apps/app/index.js` loads `src/auth/web-invitation-capture.web.ts`
to capture and strip the fragment before Expo Router reads the URL; `?token=`
is stripped and ignored. Native uses the no-op `src/auth/web-invitation-capture.ts` and reads the fragment via `Linking.useURL()`,
falling back to the router `#` param. The app keeps the token in memory and short-lived pending storage
(SecureStore on native, localStorage on web) across sign-in. Each stored entry has
a one-hour expiry. Reads reject expired entries, which are deleted at the next app
start or read; there is no background deletion while the app is closed. Valid entries
are cleared on explicit sign-out, accept, decline, or an unavailable/wrong-email
result. On the wrong-email path, the in-memory token is saved again with a new
one-hour expiry only when the user requests a new sign-in link. It sends the token
only in the accept/decline request body. `emailRedirectTo` is
the plain callback URL. The invite link is sent by this function, not by Auth,
so its fragment is irrelevant to Auth's redirect allowlist; hosted Auth must
allow the plain web and native callback URLs listed above. Require email
confirmation because acceptance trusts `email_confirmed_at` to match the
invited address.

Run the function tests with
`deno test --allow-read=supabase/functions supabase/functions`; the index-level
test reads the function source files to check the environment passthrough.
`pnpm run test:sweep` passes that scoped permission automatically.

SQL definer RPCs enforce rolling send limits and return SQLSTATE `RL429`, which
the function maps to HTTP 429. Defaults are defined in migration 0015:

- Per Parent: 10 sends per hour and 30 per 24 hours, counting creates and
  resends in rolling windows.
- Per recipient HMAC: 2 sends per hour and 3 per 24 hours across all Parents
  and invitations, counting creates and resends in rolling windows. The handler
  lowercases and strips `+tag` for every domain, and strips dots for
  `gmail.com` and `googlemail.com` only; other providers' dot aliases are not
  merged. SQL receives and stores only the keyed HMAC of that normalized value.
- Per Bookshelf: 10 invitations per 24 hours.
- Per invitation: a 60-second cooldown between sends, at most 3 attempts per
  staged batch, and 5 new batches per 24 hours.
- Definite provider 4xx responses, including 429, refund a reused retry. Resend
  409 is uncertain and neither discards nor releases the batch.

Resend, cancel, remove, and list operations require an active Parent
membership, not merely `owner_id`. `list_bookshelf_readers` returns the
Reader's current account email, which can differ from the invitation address.
On acceptance, a picked Bookshelf where the invitee is already an active Parent
keeps that Parent role and receives no Reader grant; the invitation is still
accepted. Expired staged links are cleared on next access. Invitation emails
use the plain greeting `Hello`, never a display name or email address.

For hosted setup, configure a verified Auth email provider with confirmation
required. Hosted web needs only the plain callback
`https://story.peaces.lol/auth/callback` (already allowlisted); hosted native
testing also needs `com.alipeace.familystory://auth/callback`. The local
`[auth]`, `[auth.email]`, and `[inbucket]` configuration provides local web
callbacks and a mail catcher. Before rollout, exercise send, retryable provider
failures, concurrent resend/cancel, expiry, wrong-email rejection, accept,
decline, removal, and re-invitation with synthetic accounts. Hosted migration,
function, Auth, and provider configuration still require operator verification.

From the repository root, typecheck the four Mux Edge Function entrypoints
without starting them or reading runtime secrets:

```sh
deno check supabase/functions/mux-upload/index.ts \
  supabase/functions/mux-webhook/index.ts \
  supabase/functions/mux-upload-status/index.ts \
  supabase/functions/mux-playback-token/index.ts
```

The mocked handler/client suite runs in `apps/app` with
`node scripts/test-mux-upload.mjs` and is included in `npm run -s test:sweep`.

## Cloud Story deletion (A-05)

Migration `0008_story_cloud_delete.sql` adds a service-only tombstone queue and
soft-removable Story-to-Bookshelf links. An owning active Reader can call
`request_story_deletion`; the Story is hidden on every Bookshelf immediately,
and `next_attempt_at` is set to `requested_at + interval '30 days'`. The inline
delete action only queues the tombstone and returns `{ status: "scheduled",
purgeAfter }`; it does not delete provider bytes. The Reader can undo during
those 30 days with `restore_story_deletion`, provided cleanup has never claimed
the row. A failed, unclaimed row remains restorable.

An active Parent member of a specific Bookshelf can call
`unlink_story_from_bookshelf` to soft-remove only that link. Other Bookshelves,
the Story row, and its media remain intact. The same Parent can restore that
link for 30 days with `restore_story_bookshelf_link`. Removing the last active
link queues the Story with reason `last_link_removed` and the same 30-day
window. Readers or Parents without the required active membership receive the
same `42501 Story unavailable` response for delete and restore operations.

Expired unpublished reservations are enqueued immediately by
`private.cleanup_expired_story_uploads()` and remain in `story_uploads` until
provider cleanup succeeds. The expiry worker locks each reservation before
queueing; publication locks the same row and checks its expiry again.

`functions/story-cleanup` accepts `{ action: "delete", storyId }` with a user
JWT and `{ action: "sweep" }` only with the configured
`STORY_CLEANUP_CRON_SECRET` in the `x-story-cleanup-cron-secret` header. The
scheduled sweep enqueues expirations, abandons exhausted rows, and claims up to
25 due rows using five-minute leases. Each tombstone stores
`media_bookshelf_ids`, the distinct upload shelf ids from `story_uploads` and
UUID shelf prefixes parsed from its `media_paths` snapshot. Cleanup also
rereads the live upload shelf, then paginates Storage under every distinct
`<media_bookshelf_id>/<story_id>/` prefix. It allows only snapshot and listed
paths under those prefixes, then skips paths still referenced by another
published Story. If paths or a reservation exist but no media shelf can be
resolved, cleanup records `media_shelf_unresolved`. It does not mark bytes
deleted until every expected media prefix has listed successfully.

Story cleanup considers Mux configured when both `MUX_TOKEN_ID` and
`MUX_TOKEN_SECRET` are present and non-empty; `MUX_UPLOAD_ENABLED` does not
control cleanup. With tokens present, cleanup GETs the live and recorded
uploads, cancels any that are still waiting, rereads each cancelled upload to
catch assets created during cancellation, and deletes recorded and resolved
asset ids before the passthrough search. The search catches legacy or
incomplete rows whose assets were not recorded, and runs even when no ids were
recorded.

The passthrough search scans at most 10 pages per attempt. A positive
`story_deletions.mux_search_page` resumes its first pass; a negative value
resumes the verification pass from its absolute page number, and null starts at
page 1. Once the first pass reaches a short or empty page, cleanup verifies from
page 1 because deleting assets can shift page boundaries. If verification finds
and deletes a matching asset, it restarts verification from page 1. Cleanup
marks bytes deleted only after verification reaches the end without finding a
new match. A saved next page fails the row as `mux_search_continuing` for a
one-minute retry; these continuation retries do not consume the abandonment
attempt count. Mux 404 uploads/assets count as success.

If there are no Mux ids and no saved search progress, missing tokens cause
cleanup to skip Mux so Storage-only previews can complete. If Mux ids exist
without both tokens, cleanup still deletes owned Storage objects, then records
`mux_not_configured` and retains the tombstone; it never marks the row
`bytes_deleted` or `done`. Other transient failures retry with backoff; the
tenth failed attempt sets `abandoned` while the Story remains hidden. The sweep
response includes `deleted`, `pending`, `abandoned`, and `purged` counts. Each
sweep purges `done` tombstones older than 30 days. Logs contain deletion ids and
short status codes only.

Operators can requeue a tombstone after fixing its underlying issue, including
`media_shelf_unresolved` or `mux_not_configured`, by calling service-role-only
`public.requeue_story_deletion(target_deletion_id)`. It resets status to
pending, attempts to zero, clears `last_error` and `mux_search_page`, and makes
the row due now; it does not change the original request time or reopen the
undo window.

The function gateway has `verify_jwt = false` so cron-secret requests can reach
the handler; the handler validates every delete JWT against Auth and rejects
unauthorized sweeps itself. Runtime configuration uses these environment names
only: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
`MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, and `STORY_CLEANUP_CRON_SECRET`. Supabase
database access stays server-side; no vendor receives anything beyond stored
Mux ids.

**Required release step:** schedule `{ action: "sweep" }` every 15 minutes. A
hosted `pg_cron` job using `pg_net` must send `STORY_CLEANUP_CRON_SECRET` from
Supabase Vault in the `x-story-cleanup-cron-secret` header. The Edge Function
also needs that name configured at runtime; missing runtime configuration
returns 503, and a missing or incorrect header returns 401. Do not send a
service-role bearer for sweeps. An external scheduler can send the same request
and header. Migration 0008 does not install or enable either extension and does
not create a schedule automatically. The schedule drives the day-30 Storage and
Mux media purge and calls `purge_story_deletions`; that RPC also purges
`story_deletion_events` older than 90 days, and the audit purge runs only inside
that RPC.

The handler tests use mocked Fetch responses and synthetic identifiers:

```sh
~/.deno/bin/deno check supabase/functions/story-cleanup/index.ts
~/.deno/bin/deno test supabase/functions/story-cleanup
```

The app's `npm run test:sweep` also runs the complete Supabase function Deno
suite through `apps/app/scripts/test-deno-functions.mjs`. It finds Deno on
`PATH` or under `~/.deno/bin/`; if neither is installed, local runs print a
skip message and succeed, while `CI=true` fails with an error.

`SECURITY DEFINER` helpers belong in the non-exposed `private` schema, use a
fixed empty `search_path`, and must be owned by a role with `BYPASSRLS` (the
local Supabase `postgres` role). `FORCE ROW LEVEL SECURITY` applies to table
owners that do not bypass RLS, so the definer owner must retain that attribute.

Migration 0002 revokes `anon` default privileges, and 0003 revokes
`authenticated` default privileges. Every new public table therefore needs
explicit, minimal grants where access is required, plus enabled and forced RLS
with policies before app use.

The hosted project must use a US region. `config.toml` configures local CLI
services only and does not select a hosted region. Confirm the region in the
Supabase project settings before any hosted use.

<a id="hosted-steps-for-zidane"></a>

## Hosted steps for Cid

Operator handoff only: none of these hosted commands were run for this change.
Use synthetic accounts and short invented/sample media, with no real faces,
voices, child names, or family content. Keep production's gate closed.

1. From the repository root, use an already authorized Supabase CLI session and
   link the intended project explicitly:

   ```sh
   export SUPABASE_PROJECT_REF=rpnvfmdaceodbcvysdra
   supabase link --project-ref "$SUPABASE_PROJECT_REF"
   supabase migration list
   ```

2. Hosted 0004/0005 were applied under timestamp versions. Inspect the list and
   confirm their schema matches `0004_reader_story_title_update.sql` and
   `0005_story_book_title.sql`. Then reconcile history before pushing:

   ```sh
   supabase migration repair --status applied 0004 0005
   supabase migration repair --status reverted <ts-for-0004> <ts-for-0005>
   supabase migration list
   supabase db push --dry-run
   supabase db push
   ```

   Replace the timestamp placeholders with the two versions actually listed;
   do not guess them or revert schema. Repair changes history records, not the
   applied schema. The dry run must match the reviewed set of missing migrations
   through `0020_mux_story_segments.sql`; do not assume only `0008` is pending. In particular, historical
   notes report hosted `0009`, with `0010` still pending at that time. Verify
   current history and schema rather than treating that note as live state. Do
   not use hosted `db reset` or include the local seed. See the
   [CLI migration repair reference](https://supabase.com/docs/reference/cli/supabase-migration-repair).

3. Apply and verify migration `0016_creator_story_delete_restore.sql` before
   deploying `story-cleanup`; the handler depends on the creator delete/restore
   RPC. Apply `0017_story_deletion_list_titles.sql` with the release, alongside
   the other migrations. Apply `0018_story_selection_metadata.sql` (Book/Personal
   selection on Storage Stories) and `0019_mux_story_selection.sql` (the same
   selection on Mux Stories) **before** installing an app build from the
   camera-upload branch: that client sends the selection to the publish RPC and
   to `mux-upload`, and `prepare_mux_story_upload` only accepts it after 0019.
   Deploy `mux-upload` after 0019. Apply `0020_mux_story_segments.sql`
   (multi-segment Stories on Mux) **after 0018 and 0019 and before** deploying
   the updated `mux-upload`, `mux-webhook`, `mux-playback-token` and
   `story-cleanup` Functions and before installing an app build that sends more
   than one segment: the functions call the new `story_mux_segments` table and
   the widened `prepare_mux_story_upload`, `finalize_mux_story_upload` and
   `fail_mux_story_upload` signatures. `mux-upload-status` needs no change.
   The new migration is backward compatible: reservations prepared earlier keep
   finalizing as single assets. Reverse order (functions before 0020) breaks
   `story-cleanup` and playback of multi-segment Stories. For recordings longer than 10 seconds the
   `mux-upload` secret `MUX_TEST_MODE` must be `off`; test-mode assets are
   watermarked and capped at 10 s. Then deploy the Edge Functions from this repository. The Mux webhook verifies
   its own signature, and `story-cleanup` verifies user JWTs and sweep
   credentials itself, so each uses `verify_jwt = false`; the other Mux
   functions keep JWT verification enabled:

   ```sh
   supabase functions deploy mux-upload --project-ref "$SUPABASE_PROJECT_REF"
   supabase functions deploy mux-webhook --project-ref "$SUPABASE_PROJECT_REF"
   supabase functions deploy mux-upload-status --project-ref "$SUPABASE_PROJECT_REF"
   supabase functions deploy mux-playback-token --project-ref "$SUPABASE_PROJECT_REF"
   supabase functions deploy story-cleanup --project-ref "$SUPABASE_PROJECT_REF"
   supabase functions deploy reader-invitations --project-ref "$SUPABASE_PROJECT_REF"
   ```

4. Mux, sweep, and Reader invitation secret setup is an operator step.
   These are secret **names and placeholders only**, never values to commit,
   print, or put in client env. Set them privately when authorized:

   ```sh
   supabase secrets set MUX_TOKEN_ID=... MUX_TOKEN_SECRET=... \
     MUX_WEBHOOK_SIGNING_SECRET=... MUX_SIGNING_KEY_ID=... \
     MUX_SIGNING_PRIVATE_KEY=... STORY_CLEANUP_CRON_SECRET=... \
     READER_INVITATION_RESEND_API_KEY=... \
     READER_INVITATION_EMAIL_FROM=... \
     READER_INVITATION_REDIRECT_URL=https://story.peaces.lol/auth/callback \
     READER_INVITATION_ALLOWED_ORIGIN=https://story.peaces.lol \
     READER_INVITATION_RECIPIENT_ALLOWLIST='*@resend.dev' \
     READER_INVITATION_ALLOWED_PROJECT_REFS="$SUPABASE_PROJECT_REF" \
     READER_INVITATION_TOKEN_ENCRYPTION_KEY=... \
     READER_INVITATION_RECIPIENT_HMAC_KEY=... \
     MUX_UPLOAD_ALLOWED_ORIGIN=https://story.peaces.lol \
     --project-ref "$SUPABASE_PROJECT_REF"
   ```

   Set `READER_INVITATION_EMAIL_FROM` to a verified sender whose display name
   never contains a child or Bookshelf name; the email goes out before acceptance.

   Keep `MUX_UPLOAD_ENABLED` unset/off and `EXPO_PUBLIC_MUX_UPLOAD=off` until
   intentionally running the synthetic Mux smoke check. Mux-upload also
   requires its server switch and allowlisted
   project before it can create uploads. Supabase supplies
   `SUPABASE_SERVICE_ROLE_KEY` to the Edge Function runtime for conditional
   upload binding; never put it in client configuration. Missing upload
   configuration returns 501. For that smoke check only, turn on the server
   switch and the app flag in their respective private environments, then
   return both to off afterward.
   A Storage-only preview needs no Mux credentials. Cleanup uses Mux whenever
   both token names are set and non-empty, regardless of the upload switch. If
   a tombstone contains Mux ids without both tokens, cleanup deletes its owned
   Storage objects, records `mux_not_configured`, and retains the row. Signing
   signing-key ID/private key and webhook signing secret are described in the
   Mux setup above. Migration 0013 and the Mux functions have not been applied
   or verified on hosted Storytime; use only synthetic accounts/media.

5. After the A-08 retention decision is complete and migration 0015 is applied,
   schedule the closed-invitation purge before enabling real recipients. Confirm
   `pg_cron` is enabled and that the job exists exactly once. Migration 0015
   includes this `pg_cron` example; use it only if A-08 confirms the 30-day
   default, otherwise adjust the purge call to the approved retention period:

   ```sql
   SELECT cron.schedule('purge-closed-reader-invitations', '17 3 * * *',
     $$SELECT public.purge_closed_reader_invitations()
       FROM (SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true)) AS claims;$$);
   ```

   The function only runs for the `service_role` JWT claim, which a `pg_cron`
   job does not carry by default; the transaction-local `set_config` supplies
   it. A bare `SELECT public.purge_closed_reader_invitations();` fails with
   42501. Confirm the first scheduled run in `cron.job_run_details`.

   The ledger retains send events for 48 hours, covering the 24-hour rate-limit
   window.

6. Run the hosted RLS checks with `SUPABASE_ACCESS_TOKEN` already supplied
   privately to the shell. The project ref is mandatory:

   ```sh
   SUPABASE_PROJECT_REF=rpnvfmdaceodbcvysdra ./scripts/test-supabase-rls-hosted.sh
   ```

   Require `rls-check ok` and `rls-storage ok`. The Storage suite inserts only
   reserved synthetic `@example.com` fixtures, changes roles to exercise RLS,
   and rolls back its fixtures, grants, and temporary broad policy. It checks
   member reads, non-member/anon denial, non-owner write denial, owner writes,
   removed-owner denial, and publication retries. Output contains ids/status
   only; do not enable shell tracing or print API responses.

7. Supply only public preview client configuration in ignored
   `apps/app/.env.local` or the EAS preview environment:

   ```dotenv
   EXPO_PUBLIC_SUPABASE_URL=https://rpnvfmdaceodbcvysdra.supabase.co
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-public-publishable-key
   EXPO_PUBLIC_AUTH_PROVIDER=supabase
   EXPO_PUBLIC_STORY_REPOSITORY=supabase
   EXPO_PUBLIC_AUTH_REDIRECT_URL=https://story.peaces.lol/auth/callback
   EXPO_PUBLIC_AUTH_LINK_HOST=story.peaces.lol
   EXPO_PUBLIC_MUX_UPLOAD=off
   ```

   The committed EAS preview profile sets the provider flags and exact HTTPS
   redirect. The public URL/key must still be supplied by the operator. Hosted
   UUID routes need the preview's single-page web output; when exporting a web
   preview, set `EAS_BUILD_PROFILE=preview` and serve unknown routes with
   `index.html`. The exact `/auth/callback` route must reach that app. Preserve
   the existing hosted redirect allowlist; it has no custom-scheme callbacks.

8. Provision invented Parent/Reader accounts and an active Reader membership
   through authorized admin tooling. Examples are `parent@example.com`,
   `reader@example.com`, and **Test Child A**. `seed.sql` is for local SQL
   verification, not a hosted login bootstrap. Sign-in links can also create
   accounts: the app calls `signInWithOtp` with `shouldCreateUser`. `@example.com` addresses do not receive mail:
   arrange test mail capture or a separately provisioned synthetic session
   before the smoke check. Open a PKCE link in the browser/app that requested
   it so its code verifier is available.

9. With Mux upload still off, use the Reader preview and **Use sample clip**
   to add a short synthetic Story through private Storage. The preview rejects
   camera media; native camera recordings stay local. Confirm one hosted Story,
   one link per selected Bookshelf, its private Storage objects, and preservation
   of the draft on an interrupted upload. Open the same Bookshelf from an
   authorized Parent preview session and play the Story. Other Readers should
   see only their own Stories; a non-member or signed-out session sees none.
   Reopen the Player to renew its five-minute URLs. Record device/browser
   evidence without names, emails, media URLs, tokens, or credentials.

10. For a separate Mux smoke check, set both Mux upload switches on only in the
   synthetic preview environments. Add the bundled sample clip as one MP4,
   confirm the signed `video.asset.ready` webhook finalizes exactly one Story
   on its selected Bookshelves, then play it as an authorized Parent through the
   signed HLS URL. Confirm an unauthorized session cannot request playback,
   then return both switches to off. Record status codes and synthetic ids only.

11. Smoke-check the deletion behavior with synthetic Stories on two Bookshelves.
   The owning active Reader's Delete action hides the Story everywhere and
   returns a `purgeAfter` 30 days after the request; use its Restore action to
   undo before a sweep claims the row. An active Parent removes the Story only
   from that Bookshelf; verify the other Bookshelf still reads it, then restore
   the removed link within 30 days. Removing the last active link queues the
   same 30-day purge. The inline action only schedules work; provider bytes are
   removed by the sweep after the undo window.

12. **Required release step:** schedule `{ "action": "sweep" }` every 15 minutes
    using `pg_cron` with `pg_net`. This drives the day-30 Storage/Mux media purge
    and calls `purge_story_deletions`, which also purges
    `story_deletion_events` older than 90 days; that audit purge only runs inside
    this RPC. The `net.http_post` request must include the Vault-sourced
    `STORY_CLEANUP_CRON_SECRET` in `x-story-cleanup-cron-secret`. For example,
    replace `<PROJECT_REF>` and use the same named secret configured on the Edge
    Function:

    ```sql
    select cron.schedule(
      'story-cleanup-sweep',
      '*/15 * * * *',
      $job$
      select net.http_post(
        url := 'https://<PROJECT_REF>.supabase.co/functions/v1/story-cleanup',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-story-cleanup-cron-secret',
          (select decrypted_secret from vault.decrypted_secrets
           where name = 'STORY_CLEANUP_CRON_SECRET')
        ),
        body := '{"action":"sweep"}'::jsonb
      );
      $job$
    );
    ```

    An external scheduler must send the same header. Migration 0008 does not
    install extensions or create a schedule. Check sweep counts and queue status with authorized
    operator access. If an `abandoned` item is safe to retry after its cause is
    fixed, use the service-role-only requeue operation:

    ```sql
    select public.requeue_story_deletion('<deletion-id>'::uuid);
    ```

    This resets its status, attempts, error code, and due time. It preserves the
    original request time and does not reopen Undo after a claim. `done` queue
    rows are retained for 30 days before the sweep purges them. Never place
    secret values in SQL history, logs, or this repository.

<a id="a-05-cloud-deletion-handoff-for-zidane-stacked-on-54"></a>

### A-05 cloud deletion handoff for Cid (stacked on #54)

These are future hosted steps only; no migration, deployment, secret change, or
scheduler setup has been run for this worktree. Keep synthetic data only.

1. This handoff was written for PR #55, when 0008 was the only new migration.
   The repository now also has migrations 0009–0013; use the general hosted
   steps above to inspect the complete pending sequence and dry-run before
   applying any migrations. Do not create or edit 0007.
2. Deploy `story-cleanup` with the repository's `verify_jwt = false` setting;
   the handler validates user JWTs for deletes and the cron header for sweeps.
3. Ensure the `story-cleanup` runtime has `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, and
   `STORY_CLEANUP_CRON_SECRET` configured by name. Supabase supplies its
   standard project runtime values; configure the Mux and cron secret names
   privately. Never copy secret values into this repository or the app. If
   `mux-upload` is deployed, its separate `MUX_UPLOAD_ENABLED` switch controls
   creation of new uploads; cleanup uses the two token names alone.
4. Schedule a sweep every 15 minutes with `pg_cron` and `pg_net`; make its
   `net.http_post` send the Vault-sourced `STORY_CLEANUP_CRON_SECRET` in
   `x-story-cleanup-cron-secret` as shown in step 10. An external scheduler
   must POST `{ "action": "sweep" }` with the same header. Sweeps do not accept
   service-role bearer authorization.
5. Run `story-deletion.sql` against the synthetic local database and perform a
   hosted smoke check with synthetic data only. Verify the sweep's deletion,
   abandonment, and 30-day purge counts. Record ids and status codes;
   do not record titles, notes, names, media URLs, or credentials.

## Synthetic RLS test

The seed includes only invented `@example.com` accounts and names, marked
`TEST DATA ONLY`, with no media. The RLS test transaction adds a non-member,
pending Reader, and removed Reader, plus one synthetic recording identifier.
It includes a parent-only Bookshelf and Story so the Reader checks prove that
unrelated rows stay hidden. The Reader must see exactly their own and the
Parent membership rows on Bookshelf `...010`, Story `...020`, and its matching
Story link; Bookshelf `...011` and Story `...021` stay hidden.

There are two local test paths. The existing-stack script requires Docker, the
Supabase CLI, `psql`, and an already-running local stack. From the repository
root:

```sh
supabase start
supabase db reset
./scripts/test-supabase-rls.sh
```

`scripts/test-supabase-rls.sh` checks that Docker and the local Supabase stack
are running, then uses `psql` against
`postgresql://postgres:postgres@127.0.0.1:54322/postgres` by default. Set
`SUPABASE_TEST_DATABASE_URL` to use another local test database. The SQL checks
forced RLS on all thirteen public tables, exact Parent and Reader row ids,
non-member and inactive-member visibility, and denial of writes outside the
Reader title/upload grants. The shared Storage suite exercises the new
reservation/publication path and private object policies. It also checks private definer
ownership and anon's lack of SELECT grants, then grants SELECT inside a rolled-
back transaction to prove anon receives zero rows under RLS. The same
temporary grant checks that authenticated users still see zero recordings. No
test grants or data changes survive the rollback.

The direct-container path also runs `story-deletion.sql`, which checks Reader
ownership, pending Story/media hiding, service-only queue access, expiry enqueue
behavior, shared-path exclusion, and the finish gate.

`scripts/test-supabase-rls-docker.sh` starts a disposable PostgreSQL container,
runs the pinned GoTrue auth migrations, applies repository migrations and seed
data, then runs the same RLS SQL with `ON_ERROR_STOP`. The pinned
`supabase/storage-api:v1.74.0` migration entrypoint supplies the real Storage
schema; no Storage API server is started. It checks enabled and
forced RLS on every public table and removes the container on exit. Set
`SUPABASE_RLS_CONTAINER_NAME` to choose a different container name. This path
does not require the Supabase CLI or a pre-started stack.

**Live result (2026-10-15): MET.** Re-ran
`./scripts/test-supabase-rls-docker.sh` at 19:04 ET (exit 0, `ON_ERROR_STOP`)
using `public.ecr.aws/supabase/postgres:17.11.0.004` and GoTrue v2.197.0 with
host networking; all 75 auth migrations, `migrations/0001_init.sql`,
`seed.sql`, and `tests/rls.sql` passed. All five public tables had
`relrowsecurity = true` and `relforcerowsecurity = true`. `supabase start` with
CLI 2.121.0 failed with `DbSetupError` / database container exit 1; the
direct-container route supplied the live result. See
[tests/README.md](tests/README.md) for both commands and evidence.

Do not run `supabase db reset` against a hosted project. A static inspection is
not a live database result.

**2026-10-16 preview attempt:** the direct-container script could not run because
Docker's daemon/socket is unavailable. A local PostgreSQL socket attempt was
also denied by the sandbox. Migration 0006 and its behavioural Storage SQL
therefore still require the operator's live local/hosted run; earlier passing
results above cover the older metadata schema only.

## Freya privacy gates

- **Synthetic data only:** invented names and `@example.com` addresses. No real
  faces, voices, photos, or family recordings. Strip EXIF/GPS from any synthetic
  image assets. Label fixtures and screenshots `TEST DATA ONLY`.
- **Secrets:** only the Supabase URL and publishable key (or legacy anon key) may enter the app. The
  service-role key and Mux API, webhook, and signing credentials stay in
  server-side Edge Function environment. Never put them in the app or EAS public
  environment.
- **Access and residency:** enable and force RLS on every table, deny access by
  default, and scope reads to the caller's `auth.uid()` and active Bookshelf
  membership. Keep buckets private. Use a US region for any hosted project.
  Confirm the hosted project's region is US before creating it.
- **Mux (default-off synthetic preview):** webhook finalization and signed
  playback are implemented; hosted deployment and browser/device validation
  remain pending. No public playback IDs or Mux Data SDK. Use test assets and a
  3600-second direct-upload timeout. Put IDs only in Mux passthrough/metadata;
  never put names, titles, notes, URLs, or tokens there.
- **Logs and notes:** log IDs only. Never log URLs, tokens, emails, titles, or
  notes. Listener notes stay out of logs and backup/export artifacts; this
  preview stores notes only on the RLS-protected Story row.
- **Default providers:** local auth and local StoryRepository remain the
  local defaults. The internal preview explicitly opts into remote Auth/Stories;
  production cannot opt in. Cloud errors must not silently fall back to fixtures.

Before real family data, defer until completion of Freya and counsel review:
DPAs, COPPA/consent review, vendor deletion and backup windows in writing,
iOS backup exclusion and device verification, and the A-05/A-08 legal and
privacy gates. Universal Links/App Links and production callback allowlisting
must also be complete. The Supabase Free backup/restore fit remains unverified.
This scaffold is not privacy or legal approval for real family media.
