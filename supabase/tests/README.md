# Supabase RLS verification

The synthetic SQL suites under `supabase/tests/` use only invented `@example.com` accounts and metadata and roll back their fixtures. They verify enabled and forced RLS on every public table, `private` `SECURITY DEFINER` helper ownership/search-path invariants, private `story-media` bucket policies (`storage-rls.sql`, included by `rls.sql`), cloud deletion/restore, multi-Bookshelf unlinking, Bookshelf picker, owner-only titles, Parent recording/setup, Book/Personal selection metadata, multi-segment Mux Stories, and Reader invitations/limits.

The direct Docker runner also calls `scripts/test-reader-invitations-parallel.sh` after the SQL suites to verify concurrent create/resend caps; it is not sent to the hosted SQL helper.

## Existing local Supabase stack

When a local Supabase stack is already running (requires Docker, Supabase CLI, and `psql`):

```sh
supabase start
supabase db reset
./scripts/test-supabase-rls.sh
```

Defaults to `127.0.0.1:54322`; override with `SUPABASE_TEST_DATABASE_URL`. Never run `supabase db reset` against a hosted project.

## Direct disposable PostgreSQL container

When the Supabase CLI stack cannot start (no CLI or running stack needed):

```sh
./scripts/test-supabase-rls-docker.sh
```

Applies pinned GoTrue auth migrations, pinned Storage schema migrations, every repository migration in filename order (replaying 0010 in place to prove idempotency), `supabase/seed.sql`, and all top-level SQL suites with `ON_ERROR_STOP`, then removes the container on exit. Set `SUPABASE_RLS_CONTAINER_NAME` to choose a different container name (refuses to reuse an existing container).

## Hosted check

Supply `SUPABASE_PROJECT_REF` explicitly and provide `SUPABASE_ACCESS_TOKEN` privately to `scripts/test-supabase-rls-hosted.sh`. Never use shell tracing or print these values. Default (`--read-only`) mode sends read-only Management API queries to inspect RLS, private helpers, grants, bucket config, migration versions, cleanup RPC counts, and `pg_cron` metadata without running fixture suites, invoking functions, or reading Vault values; a metadata-only exit 0 is not a behavioral readiness pass.

```sh
./scripts/test-supabase-rls-hosted.sh --read-only
```

Only an operator authorized to run synthetic transactional fixtures should run:

```sh
./scripts/test-supabase-rls-hosted.sh --run-synthetic-suites
```

Keep read-only inspection SQL under `verification/`, outside the automatically discovered fixture directory. `migration-*.sql` files are metadata-only assertions without seed injection.

All three runners accept `--list-suites` without database or auth access. Run offline mocked helper regressions with:

```sh
./scripts/test-supabase-rls-helpers.sh
```

See the [2026-10-17 readiness inspection](../../docs/testing/hosted-readiness-2026-10-17.md) for historical hosted evidence and blockers.
