# Supabase scaffold

This is an initial, metadata-only scaffold for Roadmap 4. No hosted Supabase
project, Mux integration, or real-family-data path is approved or configured.
The checked-in app defaults to local auth and the local StoryRepository.

## App configuration

Copy `apps/app/.env.example` to `apps/app/.env.local` for local development.
Environment files are ignored at the repository and app levels except for the
checked-in `.env.example` template.
Only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` may be
available to the app; both are public client configuration, never secrets.
`SUPABASE_SERVICE_ROLE_KEY` and all Mux credentials belong only in server
function/EAS secret environments. Never add them to app `.env` files or EAS
public environment variables.

Defaults are `EXPO_PUBLIC_AUTH_PROVIDER=local` and
`EXPO_PUBLIC_STORY_REPOSITORY=local`. The auth provider accepts `local` or
`supabase`; the repository only selects the Supabase scaffold when
`EXPO_PUBLIC_STORY_REPOSITORY=supabase` in a development build. Release builds
keep the local repository. Do not add the Supabase selection to EAS build
profiles until the repository implementation and privacy gates are reviewed.

The native Supabase auth scaffold persists sessions with AsyncStorage; web uses
the browser's localStorage. Expo Go remains on local auth by default. The
magic-link redirect allow-list must use these exact URLs, with no wildcards:

- Native development build: `app://auth/callback` (the scheme in
  `apps/app/app.json`).
- Web development: `http://localhost:8081/auth/callback`.

The app uses the same `/auth/callback` path for native and web magic-link
redirects. Add both exact URLs to Supabase Auth settings when using both
platforms.

## Database boundary

`migrations/0001_init.sql` defines Bookshelves, contextual memberships, Stories,
Story-to-Bookshelf links, and a metadata-only recordings table. Row-level
security is enabled on every table. Client reads have explicit
Bookshelf-scoped policies: Parents can read Stories on their Bookshelves and
Readers can read only Stories they created there. A member can read parent
membership rows on their Bookshelves and their own membership row. There are no
client write grants or policies in this scaffold. The recordings table has no client grant
or policy; it stores provider identifiers only and is reserved for server-side
authorization. A future private Storage bucket must have member-scoped policies;
this migration creates no bucket. Video belongs in Mux, not Supabase Storage.

The hosted project must use a US region. `config.toml` configures local CLI
services only and does not select a hosted region. Confirm the region in the
Supabase project settings before any hosted use.

`seed.sql` contains only invented test users and records, uses
`parent@example.com` and `reader@example.com`, and starts with `TEST DATA ONLY`.
It contains no media. Before local CLI use, choose and pin a Supabase CLI
version and install Docker. `supabase start` and `supabase db reset` operate on
the local Docker database; reset reloads only the synthetic fixture. Never run
synthetic reset/disposal commands against a hosted project.

## Freya privacy gates

- **Synthetic data only:** invented names and `@example.com` addresses. No real
  faces, voices, photos, or family recordings. Strip EXIF/GPS from any synthetic
  image assets. Label fixtures and screenshots `TEST DATA ONLY`.
- **Secrets:** only the Supabase URL and anon key may enter the app. The
  service-role key and Mux API, webhook, and signing credentials stay in
  server-side environment/EAS secrets. Never put them in the app or EAS public
  environment.
- **Access and residency:** enable RLS on every table, deny access by default,
  and scope reads to the caller's `auth.uid()` and active Bookshelf membership.
  Keep buckets private. Use a US region for any hosted project. Confirm the
  hosted project's region is US before creating it.
- **Mux (future; not implemented):** signed playback only; no public playback
  IDs and no Mux Data SDK. Set a seven-day direct-upload timeout. Put IDs only
  in Mux passthrough/metadata; never put names, titles, notes, URLs, or tokens
  there. Upload, webhook, and playback-token functions remain deferred.
- **Logs and notes:** log IDs only. Never log URLs, tokens, emails, titles, or
  notes. Listener notes stay out of logs and backup/export artifacts; this
  scaffold does not add a cloud notes column.
- **Default providers:** local auth and local StoryRepository remain the
  defaults. Remote StoryRepository selection is development-only and off in
  builds. Cloud errors must not silently fall back to local fixtures.

Before real family data, defer until completion of Freya and counsel review:
DPAs, COPPA/consent review, vendor deletion and backup windows in writing,
iOS backup exclusion and device verification, and the A-05/A-08 legal and
privacy gates. The Supabase Free backup/restore fit also remains unverified.
This scaffold is not privacy or legal approval for real family media.
