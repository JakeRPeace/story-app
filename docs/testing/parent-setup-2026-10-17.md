# Roadmap 9: Parent setup and Your Library

Date: 2026-10-17. Draft [PR #62](https://github.com/ali-peace/story-app/pull/62),
branch `codex/roadmap9-parent-setup`, stacked on PR #61. The work uses
synthetic accounts and Story metadata only. Migration
0012 has not been applied to the hosted project.

## Implemented in this branch

- Supabase preview offers separate **Create an Account** and **Log In** magic
  link paths. The authenticated Library guides a new Parent through a private
  profile before the first Bookshelf.
- Parents can create another Child and Bookshelf from Your Library. The
  database RPC creates both rows and the owning Parent membership atomically.
- Profiles and Children use optional bundled garden-symbol avatars. This slice
  does not upload personal photos or store image URLs.
- Your Library maps all accessible Bookshelves and their normalized Child
  identity. New Parents see a first-Bookshelf empty state; existing Parents can
  add another Child.
- After creating a Child, a Parent can select Stories from an owned Bookshelf
  to reuse. The RPC adds or restores only `story_bookshelves` availability
  links; it preserves the original Story and media, rejects cross-family
  targets and Stories pending deletion, and is retry-safe. It does not add
  Readers to the new Bookshelf.
- Session access-data failures retain the signed-in identity and show a retry
  path. Library and Story reads continue to fail closed instead of using local
  fixtures.
- Migration 0012 adds profile/Child RLS, backfills legacy Bookshelf Child
  records, and defines the two Parent setup RPCs. A narrow private helper lets
  profile RLS resolve Parent-to-Reader visibility without exposing Reader
  membership rows to clients. Synthetic SQL coverage and app regressions are
  included.

## Validation

- Passed: `npx tsc --noEmit`.
- Passed: `npm run lint` (`expo lint --max-warnings 0`).
- Passed: focused Story mapper, Family setup, and cloud deletion regressions.
- Passed: Expo web static export; `/child/new` is included among the exported
  routes.
- Passed: `STORAGE_CRASH_FILTER='manifest save' npm run test:sweep`; the full
  app sweep passed with the crash matrix narrowed to the two manifest-save
  cases. The unfiltered `node scripts/test-storage-crash.mjs` run also passed
  all 24,575 native/web kill points, including pending-take cleanup.
- The SQL/RLS suites, including `supabase/tests/parent-setup.sql`, were not
  executed: `docker info` could not access the Docker daemon socket in this
  environment. No hosted database, function, or schedule was changed.

The static export and app checks do not replace hosted RLS execution or native
device validation. Keep real family media gated until the existing privacy,
retention, hosted, and device requirements are met.
