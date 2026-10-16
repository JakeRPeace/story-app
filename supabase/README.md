# Supabase scaffold

This is a synthetic, metadata-only hosted-readiness scaffold for Roadmap 4. No
hosted Supabase project, Mux integration, or real-family-data path is approved or
configured. The checked-in app defaults to local auth and the local
StoryRepository.

## App configuration

Copy `apps/app/.env.example` to `apps/app/.env.local` for local development.
Environment files are ignored at the repository and app levels except for the
checked-in `.env.example` template. Only `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_ANON_KEY` may be available to the app; both are public
client configuration, never secrets. The Supabase anon key is client-side only.
`SUPABASE_SERVICE_ROLE_KEY` and all Mux credentials belong only in server
function/EAS secret environments. Never add them to app `.env` files or EAS
public environment variables.

Defaults are `EXPO_PUBLIC_AUTH_PROVIDER=local` and
`EXPO_PUBLIC_STORY_REPOSITORY=local`. Supabase auth and repository selection
remain `__DEV__`-only. The repository is opt-in with
`EXPO_PUBLIC_STORY_REPOSITORY=supabase`; release builds keep the local
repository. Existing screens still use the local-story hook and are not wired
to await repository reads. Do not enable the Supabase repository flag until
screen async wiring is complete. A cloud error must never silently fall back to
local fixture data.

## Magic-link redirect setup

The app scheme is `com.alipeace.familystory`. The default callback path is
`/auth/callback`; the Expo Router route exchanges the PKCE code and then returns
to the app. Cold starts and warm links are handled by Expo Router. The Supabase
client disables automatic URL exchange so this route is the only code-exchange
handler.

Native Supabase sessions use `expo-secure-store`; values larger than 2048 UTF-8
bytes emit a value-free warning and are persisted in chunks. Web continues to
use AsyncStorage (browser localStorage), which any script running on the page can read; treat web sessions as XSS-exposed. Remote auth remains `__DEV__`-gated, with local auth as the
default.

In Supabase Dashboard → Authentication → URL Configuration, use these exact
redirect entries. Add no wildcards:

- `com.alipeace.familystory://auth/callback`
- `http://localhost:8081/auth/callback` (development only)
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
Story-to-Bookshelf links, and a metadata-only recordings table. Every public
table enables and forces RLS. Authenticated clients can read Bookshelves,
membership rows visible to the caller, visible Stories, and authorized
Story-to-Bookshelf links. Readers see only Stories they created on active
Bookshelves; Parents can see Stories on their Bookshelves. The membership policy
lets a Reader see their own membership and Parent membership rows on an active
Bookshelf; pending and removed Readers can see their own status row but cannot
read that Bookshelf or its Stories. Parent reads of Reader membership rows are
deferred, matching the current migration policy.
The `recordings` table has no client grant or policy. No client write grants or
policies exist;
repository write calls fail with
`Supabase writes unavailable: no write policies yet`.

The first schema has no Reader profile names, book-cover URLs, media playback
URLs, or cloud listener-note column. Remote summaries therefore use the
“someone special” Reader fallback, have no playback source, and omit notes.
Playback and those fields require later schema and privacy decisions. A future
private Storage bucket must have member-scoped policies; this migration creates
no bucket. Video belongs in Mux, not Supabase Storage.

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
forced RLS on all five public tables, exact Parent and Reader row ids,
non-member and inactive-member visibility, and insert/update/delete denial for
the Reader and non-member on all five tables. It also checks private definer
ownership and anon's lack of SELECT grants, then grants SELECT inside a rolled-
back transaction to prove anon receives zero rows under RLS. The same
temporary grant checks that authenticated users still see zero recordings. No
test grants or data changes survive the rollback.

`scripts/test-supabase-rls-docker.sh` starts a disposable PostgreSQL container,
runs the pinned GoTrue auth migrations, applies repository migrations and seed
data, then runs the same RLS SQL with `ON_ERROR_STOP`. It checks enabled and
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

## Freya privacy gates

- **Synthetic data only:** invented names and `@example.com` addresses. No real
  faces, voices, photos, or family recordings. Strip EXIF/GPS from any synthetic
  image assets. Label fixtures and screenshots `TEST DATA ONLY`.
- **Secrets:** only the Supabase URL and anon key may enter the app. The
  service-role key and Mux API, webhook, and signing credentials stay in
  server-side environment/EAS secrets. Never put them in the app or EAS public
  environment.
- **Access and residency:** enable and force RLS on every table, deny access by
  default, and scope reads to the caller's `auth.uid()` and active Bookshelf
  membership. Keep buckets private. Use a US region for any hosted project.
  Confirm the hosted project's region is US before creating it.
- **Mux (future; not implemented):** signed playback only; no public playback
  IDs and no Mux Data SDK. Set a seven-day direct-upload timeout. Put IDs only
  in Mux passthrough/metadata; never put names, titles, notes, URLs, or tokens
  there. Upload, webhook, and playback-token functions remain deferred.
- **Logs and notes:** log IDs only. Never log URLs, tokens, emails, titles, or
  notes. Listener notes stay out of logs and backup/export artifacts; this
  scaffold does not add a cloud notes column.
- **Default providers:** local auth and local StoryRepository remain the
  defaults. Remote auth and repository selection are development-only and off
  by default. Cloud errors must not silently fall back to local fixtures.

Before real family data, defer until completion of Freya and counsel review:
DPAs, COPPA/consent review, vendor deletion and backup windows in writing,
iOS backup exclusion and device verification, and the A-05/A-08 legal and
privacy gates. Universal Links/App Links and production callback allowlisting
must also be complete. The Supabase Free backup/restore fit remains unverified.
This scaffold is not privacy or legal approval for real family media.
