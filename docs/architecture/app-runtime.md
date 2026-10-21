# Expo app runtime map

This page describes the architecture that is implemented in `apps/app/`. It is
an orientation guide for maintainers; product behavior and release gates remain
defined by the [design requirements](../design/README.md), the
[recording recovery decision](../decisions/A-06-recording-upload-recovery.md),
and the [Supabase guide](../../supabase/README.md).

## Startup and navigation

`src/app/` contains Expo Router routes. `_layout.tsx` hydrates local Story data,
loads fonts, and installs the auth and navigation providers. Screens are kept
separate from reusable components, data access, and domain types:

| Area | Responsibility |
|---|---|
| `src/app/` | Library, Bookshelf, record, player, account setup, and auth callback routes. |
| `src/components/` | Screen parts and focused recording/player behavior. |
| `src/auth/` | Auth provider selection, session state, redirect handling, and viewer role resolution. |
| `src/data/` | Repository implementations, local persistence, media handling, and hosted upload submission. |
| `src/domain/` | Shared family and Story types and setup rules. |

Use Expo Router for navigation. Keep non-route modules outside `src/app/` so
they do not become routes.

## Story data boundary

`src/data/index.ts` is the app-facing repository seam. The local Story
repository is the default. The Supabase Story repository is selected only when
both auth and Story repository providers opt in and hosted preview is enabled
(development or the internal EAS preview marker). Production configuration
keeps that gate closed. `useAppStories` keeps local draft recovery available
while hosted reads load; hosted read failures are surfaced and do not silently
switch to fixture data.

The local repository stores records in a versioned manifest. Native captured
media lives in app-private storage. On web, the manifest uses browser
`localStorage`, while captured camera clips are not stored; the preview can use
bundled sample media. `local-manifest-core.ts` owns manifest validation, migration, expiry, recovery,
and deletion policy. `local-store.ts` and `local-store.web.ts` implement the
platform-specific persistence and protection details. Preserve the storage
abstractions and migration compatibility when changing manifest fields or media
paths. Recovery backups omit Story titles and notes. Native media backup
exclusion is handled by the local Expo module in `modules/story-media-backup/`;
the manifest and unrelated Documents data are not excluded by that module.

## Recording and submission flow

1. The recorder creates or reuses a local draft and writes captured media into
   the app's private Story store. Native camera interruption recovery uses a
   pending-take marker; it is separate from the finished draft manifest.
2. The review flow can update the title and destination Bookshelves. A local
   submission finishes the Story in the local repository.
3. Hosted preview accepts only the bundled synthetic sample clip. `submit-story.ts`
   reserves the primary Bookshelf, publishes through the selected repository,
   and discards local media only after the server confirms publication. Notes
   are kept local and are not sent by this preview upload path.
4. The Player reads local media or requests authorized hosted playback sources.
   Hosted URLs are short-lived; the playback source resolver and signed playback
   helpers renew them as needed.

Keep the finished draft as the durable source until hosted publication confirms.
For detailed failure, retention, and repair behavior, follow A-06 and the
[recording reliability evidence](../testing/recording-reliability-2026-10-17.md).

## Configuration references

- App startup and EAS release gate: [apps/app README](../../apps/app/README.md).
- Hosted environment, redirects, schema, functions, and credentials: [Supabase README](../../supabase/README.md).
- App environment template: [`apps/app/.env.example`](../../apps/app/.env.example).
- Current visual tokens and screen requirements: [design archive](../design/README.md).

Do not put service-role or Mux credentials in the app bundle or client
environment. The Supabase guide is the source for hosted setup and operational
steps.
