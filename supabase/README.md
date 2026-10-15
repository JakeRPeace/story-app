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

Native auth sessions currently use AsyncStorage. SecureStore is deferred in
this draft, so the session value is not stored by the app through an encrypted
SecureStore adapter.

In Supabase Dashboard → Authentication → URL Configuration, use the following
exact local development values. Add no wildcards:

- Site URL: `http://localhost:8081`
- Additional Redirect URL: `http://localhost:8081/auth/callback`
- Additional Redirect URL: `com.alipeace.familystory://auth/callback`

The native URL is stable in a development or production build with the
configured scheme. Expo Go generates a different, unstable URL, so keep its
default auth provider local. `EXPO_PUBLIC_AUTH_REDIRECT_URL` is an optional
public override for a specific environment; if it is set, add that exact URL to
the Supabase redirect allowlist. For hosted web, replace the local web callback
with the real web origin and add the resulting exact `/auth/callback` URL. Do
not copy the placeholder in `.env.example` into Supabase settings.

Before real users, configure and verify iOS Universal Links and Android App
Links for the production HTTPS domain, including Apple's
`apple-app-site-association` file and Android's `assetlinks.json`. Add only the
verified exact HTTPS callback URL to the Supabase allowlist. The custom URI
scheme is for synthetic development and is not a substitute for associated
domain links for real users.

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

This test requires Docker, the Supabase CLI, and `psql`. The local RLS script
has **not been run live**. When those prerequisites are available, run from the
repository root:

```sh
supabase start
supabase db reset
./scripts/test-supabase-rls.sh
```

The script checks that Docker and the local Supabase stack are running, then
uses `psql` against
`postgresql://postgres:postgres@127.0.0.1:54322/postgres` by default. Set
`SUPABASE_TEST_DATABASE_URL` to use another local test database. It exits
non-zero on any mismatch. The SQL checks forced RLS on all five public tables,
exact Parent and Reader row ids, non-member and inactive-member visibility, and
insert/update/delete denial for the Reader and non-member on all five tables.
It also checks private definer ownership and anon's lack of SELECT grants, then
grants SELECT inside a rolled-back transaction to prove anon receives zero
rows under RLS. The same temporary grant checks that authenticated users still
see zero recordings. No test grants or data changes survive the rollback.

Do not run `supabase db reset` against a hosted project. If Docker, Supabase CLI,
or `psql` is unavailable, report the RLS test as not run; do not treat a static
inspection as a live database result.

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
