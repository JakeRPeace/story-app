# Supabase dev preview

Roadmap 4's synthetic dev preview can upload the bundled sample clip to private
Storage, publish its metadata through the Supabase StoryRepository, and read it
from another authorized preview session. Camera recordings stay local. Hosted
Storytime is project `rpnvfmdaceodbcvysdra`. As of 2026-12-21, migrations
`0001`–`0026` are applied and reconciled (`db push --remote --dry-run` reports
up to date), all 8 Edge Functions are deployed, all 8 Mux secrets and
`READER_INVITATION_RECIPIENT_HMAC_KEY` are set, and `pg_cron` jobs are active;
Resend email-invite and Gemini Prompt Spark secrets remain unset. See
[the readiness checklist](../docs/operations/production-readiness.md) and the
[Edge Function contract map](../docs/architecture/edge-functions.md).
Real family media remains gated by Freya/A-08; production builds remain blocked.

## App configuration

Copy `apps/app/.env.example` to `apps/app/.env.local` for local development.
Map the dashboard's public `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to
`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
(`EXPO_PUBLIC_SUPABASE_ANON_KEY` is a compatibility fallback). The template
points at `https://rpnvfmdaceodbcvysdra.supabase.co` with a placeholder key.
No service-role key or Mux credential belongs in app code, app env files, EAS
client configuration, or the repository. Mux secrets are server environment
values read only by the Edge Function through `Deno.env.get(...)`.

Defaults are `EXPO_PUBLIC_AUTH_PROVIDER=local`,
`EXPO_PUBLIC_STORY_REPOSITORY=local`, `EXPO_PUBLIC_MUX_UPLOAD=off`, and
`EXPO_PUBLIC_READERS=off`. Supabase providers activate only in `__DEV__` or the
committed internal EAS `preview` profile (which pins
`EXPO_PUBLIC_AUTH_REDIRECT_URL=https://story.peaces.lol/auth/callback`). For a
local development build, explicitly select both providers as `supabase`; set
`EXPO_PUBLIC_READERS=on` to enable Readers screens in dev. Roles come from
active Bookshelf membership and ownership, never user metadata. Profile and
Child avatars use bundled garden symbols, never uploaded family photos.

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

Storytime's hosted existing allowlist is exactly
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
  - Set `appIDs` to `["T2TFJL5T26.com.alipeace.familystory"]`.
  - Match `/auth/callback` with a `components` entry (`"/": "/auth/callback"`).
  - Its `applinks.details` entry should have the shape:
    `{"appIDs":["T2TFJL5T26.com.alipeace.familystory"],"components":[{"/":"/auth/callback","comment":"Matches magic-link sign-in and Reader invitation callback URLs"}]}`.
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

## Database and media boundary

Schema and authorization live in `supabase/migrations/` (`0001_init.sql` through
`0026_client_failure_events.sql`) and are verified by [`supabase/tests/rls.sql`](tests/rls.sql),
[`supabase/tests/storage-rls.sql`](tests/storage-rls.sql), and
[`supabase/tests/story-deletion.sql`](tests/story-deletion.sql) (see
[`supabase/tests/README.md`](tests/README.md)); HTTP/auth contracts live in
[`docs/architecture/edge-functions.md`](../docs/architecture/edge-functions.md)
(with signature/cron-secret checks tested in `supabase/functions/mux-webhook/handler.test.ts`
and `supabase/functions/story-cleanup/handler.test.ts`). Key operational constraints:

- **Default privileges, RLS, and service-only RPCs:** All public tables enable
  and force RLS (asserted in [`tests/rls.sql`](tests/rls.sql)). Migrations
  0002–0003 revoke `anon` and `authenticated` default privileges; every new
  public table requires explicit, minimal grants plus enabled and forced RLS
  before app use. `SECURITY DEFINER` helpers belong in the non-exposed `private`
  schema with a fixed empty `search_path` and a `BYPASSRLS` owner (local
  `postgres`). The `story-cleanup` Edge Function removes queued Storage objects
  and Mux assets before calling the service-only finish function to remove Story
  and reservation metadata; migration 0013 uses service-only finalization/failure RPCs.
- **Private Storage (`story-media`) and non-persistence:** `public=false`, MP4
  only, 50 MiB per object. Object paths and vendor metadata contain ids only
  (`<bookshelf_id>/<server_story_id>/<ordered_index>.mp4`). Signed playback URLs
  are issued on Player open/refresh for 300 seconds and are never persisted. The
  service-role key is used only by Edge Functions and never shipped to the app.
  Upload/playback URLs and signed tokens are never persisted. Log IDs only.
  Notes are synced on hosted Stories as of migration 0027 (`stories.note`,
  owner-only `UPDATE (note)`), and stay out of Mux metadata/passthrough, logs,
  and local recovery backups.
- **Client failure events (migration 0026):** Hosted/TestFlight clients POST
  ids-only failure breadcrumbs through `report_client_failure` (rate-limited).
  Rows live in `client_failure_events` (service-role read only; 14-day purge via
  `purge_client_failure_events`). Poll recent failures with
  `select at, source, phase, code, http_status, message, platform, app_version, actor_id
  from client_failure_events order by at desc limit 50;`.

- **Mux preview (default-off):** Requires both `EXPO_PUBLIC_MUX_UPLOAD=on` and
  server `MUX_UPLOAD_ENABLED=on`. By default only the bundled sample clip is
  uploaded; `EXPO_PUBLIC_CAMERA_UPLOAD=on` streams native camera segments (up to
  20 segments / 30 min total, migration 0020) directly from disk to Mux. On web,
  the Player uses `hls.js` when MSE is needed and native HLS otherwise.
- **US region:** `supabase/config.toml` configures local CLI services only;
  confirm the hosted project's US region in the Supabase dashboard.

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

### TestFlight

The `testflight` EAS profile sets the client switch `EXPO_PUBLIC_MUX_UPLOAD`
to `"on"` and turns `EXPO_PUBLIC_CAMERA_UPLOAD` on. Camera upload still does nothing
on Mux until the server secrets in the list above are set on the Supabase
project as Edge Function secrets (dashboard or CLI). A TestFlight build needs:

- `MUX_UPLOAD_ENABLED=on` before `mux-upload` will create an upload.
- `MUX_TOKEN_ID` and `MUX_TOKEN_SECRET` for the Mux API.
- `MUX_WEBHOOK_SIGNING_SECRET` so `mux-webhook` can verify `video.asset.ready`
  and `video.asset.errored`.
- `MUX_SIGNING_KEY_ID` and `MUX_SIGNING_PRIVATE_KEY` for signed playback.
- `MUX_UPLOAD_ALLOWED_ORIGIN` when the upload page origin is not the default
  `https://story.peaces.lol`.
- `MUX_UPLOAD_ALLOWED_PROJECT_REFS` when the project ref is not the default.
- Jake accepted real Mux mode for TestFlight on 2026-12-07 (`MUX_TEST_MODE=off`) while A-05/A-08 are open, so production stays gated.

Put those only in the Supabase function environment. Do not put secret values
in the client, `app.config.ts`, `app.json`, `eas.json`, or a committed env
file. Logs stay ids only.

No vendor keys are committed; keep both switches off by default. See the
[Mux direct upload API](https://www.mux.com/docs/api-reference/video/direct-uploads/create-direct-upload),
[webhook guide](https://www.mux.com/docs/core/listen-for-webhooks), and
[secure playback guide](https://www.mux.com/docs/guides/secure-video-playback).

## Parent settings and child photos

Migration `0021_parent_settings.sql` lets the owning Parent edit a child, store
one current profile photo in the private `child-photos` bucket, and create a
child-scoped invite link. Migrations `0022` and `0023` keep a replaced photo
unreadable and apply the email invitation recipient caps to share links.
Active Readers and the owning Parent can read only the current photo.
Replacing, removing, or deleting a child queues `child_photo_deletions` for the
`story-cleanup` sweep, which pages through every object under that child.
Link invitations do not send email and do not require
`READER_INVITATION_RECIPIENT_ALLOWLIST` or Resend credentials; they still
enforce auth, Parent ownership, `READER_INVITATION_ALLOWED_PROJECT_REFS`,
`READER_INVITATION_REDIRECT_URL`, `READER_INVITATION_RECIPIENT_HMAC_KEY`, and
all SQL rate limits. A share link has no recipient address, so any other
confirmed account can accept a live link. Each child shares one recipient HMAC,
so the same recipient hourly cap (2) and daily cap (3) apply. Email invitations
keep the Resend path and recipient allowlist below. `EXPO_PUBLIC_READERS=on`
gates Reader management in the app. Expo Go local demo auth can open the
screens; photo upload and link acceptance need the hosted preview.

Child photos are resized on the device, and EXIF/GPS is stripped there before
upload (`preparedChildPhotoBytes`). That stays client-side on purpose: the
private bucket stores the cleaned JPEG, and the API never receives the
original file to strip it again. A unit test checks the prepared bytes have
no EXIF APP1 segment and no GPS marker.

## Reader invitation preview

Reader invitation persistence and the hardened `reader-invitations` Edge
Function (migrations 0014–0015) are on master; hosted rollout remains
unavailable until migrations are applied, the function is deployed, and all five
real-recipient gates in [production readiness](../docs/operations/production-readiness.md)
are met. Use synthetic recipients and data only.

Configure these names as Edge Function settings/secrets only:

- `READER_INVITATION_RESEND_API_KEY`
- `READER_INVITATION_EMAIL_FROM` (verified sender; its display name must never
  contain a child or Bookshelf name, because the email goes out before acceptance)
- `READER_INVITATION_REDIRECT_URL=https://story.peaces.lol/auth/callback`
- `READER_INVITATION_ALLOWED_ORIGIN=https://story.peaces.lol` (accepts
  comma-separated exact origins, e.g.
  `https://story.peaces.lol,https://family-story-app.pages.dev`)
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

The recipient allowlist is checked before an email invitation row is created and
again on resend against the email stored on that invitation. An unset or empty
allowlist blocks every email recipient (share-link creation does not send email
and is not gated by it). A blocked recipient returns `403
RECIPIENT_NOT_ALLOWED`; logs must not contain PII. For the hosted preview, use
`*@resend.dev` plus named team test inboxes (configured privately); Resend
rejects `example.com` addresses. For local accept-flow testing, use the local
Supabase mail catcher (Inbucket/Mailpit web UI, CLI default
`http://127.0.0.1:54324`) instead of real email.
Real test-inbox addresses live only in the server
`READER_INVITATION_RECIPIENT_ALLOWLIST` setting, never in the repo, docs or tests.

`READER_INVITATION_ALLOWED_PROJECT_REFS` accepts comma-separated refs and fails
closed when unset (include `local` for local Supabase CLI URLs). Keep
`READER_INVITATION_TOKEN_ENCRYPTION_KEY` stable while resends are staged and
`READER_INVITATION_RECIPIENT_HMAC_KEY` stable because rotation resets recipient
rate-limit history. Resend is the current sender in
`supabase/functions/reader-invitations/email-sender.ts` (provider choice
remains pending Jake's sign-off).

Invitation links carry the token in the URL fragment (`/auth/callback#token=…`),
so hosted Auth needs only the plain web and native callback URLs listed above;
require hosted Auth email confirmation because acceptance trusts
`email_confirmed_at` to match the invited address. Run all Edge Function tests
with `deno test --allow-read=supabase/functions supabase/functions` (included in
`pnpm run test:sweep`). Before hosted rollout, exercise send, retryable
provider failures, concurrent resend/cancel, expiry, wrong-email rejection,
accept, decline, removal, and re-invitation with synthetic accounts.

## Cloud Story deletion (A-05)

Migrations `0008_story_cloud_delete.sql`, `0016_creator_story_delete_restore.sql`,
`0017_story_deletion_list_titles.sql`, and `supabase/functions/story-cleanup`
implement A-05 soft delete (30-day undo, then server sweep purge of DB rows,
Storage prefix, and Mux uploads/assets) and Parent Bookshelf unlinking; see
[`docs/architecture/edge-functions.md`](../docs/architecture/edge-functions.md)
and the handler/SQL tests for exact retry, lease, and error semantics.

- **Mux cleanup switch:** `story-cleanup` cleans Mux whenever both `MUX_TOKEN_ID`
  and `MUX_TOKEN_SECRET` are non-empty (`MUX_UPLOAD_ENABLED` does not gate
  cleanup). If a tombstone has Mux IDs without both tokens, cleanup removes
  owned Storage objects, records `mux_not_configured`, and retains the row.
- **Requeueing abandoned rows:** After fixing the underlying cause (such as
  `media_shelf_unresolved` or `mux_not_configured`), an operator can call
  service-role-only `public.requeue_story_deletion(target_deletion_id)` (resets
  attempts/error and makes the row due now without reopening Undo).
- **Required release step:** Schedule `{ "action": "sweep" }` every 15 minutes
  via hosted `pg_cron` + `pg_net` (or an external scheduler) sending
  `STORY_CLEANUP_CRON_SECRET` from Supabase Vault in
  `x-story-cleanup-cron-secret` (never a service-role bearer). Migration 0008
  does not enable extensions or create a schedule. The sweep drives day-30 media
  purges, day-30 `done` tombstone purges, and day-90 `story_deletion_events`
  audit purges inside `purge_story_deletions`.
- **Function tests:** `pnpm run test:sweep` in `apps/app` runs all Deno Edge
  Function tests (skips locally if Deno is absent; fails in CI).

<a id="hosted-steps-for-zidane"></a>
<a id="a-05-cloud-deletion-handoff-for-zidane-stacked-on-54"></a>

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
   credentials itself, so each uses `verify_jwt = false`.
   `reader-invitation-preview` also uses `verify_jwt = false` because the public
   landing page posts the fragment token and has no user session; the handler
   returns child details only for a live link. The other Mux
   functions keep JWT verification enabled:

   ```sh
   supabase functions deploy mux-upload --project-ref "$SUPABASE_PROJECT_REF"
   supabase functions deploy mux-webhook --project-ref "$SUPABASE_PROJECT_REF"
   supabase functions deploy mux-upload-status --project-ref "$SUPABASE_PROJECT_REF"
   supabase functions deploy mux-playback-token --project-ref "$SUPABASE_PROJECT_REF"
   supabase functions deploy story-cleanup --project-ref "$SUPABASE_PROJECT_REF"
   supabase functions deploy reader-invitations --project-ref "$SUPABASE_PROJECT_REF"
   supabase functions deploy reader-invitation-preview --project-ref "$SUPABASE_PROJECT_REF"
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

## Synthetic RLS test

See [`supabase/tests/README.md`](tests/README.md) for the local stack,
disposable Docker container, hosted read-only/synthetic, and offline helper
test commands. Never run `supabase db reset` against a hosted project, and
never treat static inspection as a live database result.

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
  notes. Listener notes sync to hosted Stories (migration 0027) and stay out of
  Mux metadata/passthrough, logs, and local recovery backups.
- **Default providers:** local auth and local StoryRepository remain the
  local defaults. The internal preview explicitly opts into remote Auth/Stories;
  production cannot opt in. Cloud errors must not silently fall back to fixtures.

Before real family data, defer until completion of Freya and counsel review:
DPAs, COPPA/consent review, vendor deletion and backup windows in writing,
iOS backup exclusion and device verification, and the A-05/A-08 legal and
privacy gates. Universal Links/App Links and production callback allowlisting
must also be complete. The Supabase Free backup/restore fit remains unverified.
This scaffold is not privacy or legal approval for real family media.
