# Supabase RLS verification

The synthetic RLS suite uses only invented accounts and metadata. It covers
exact Parent and Reader visibility, non-member and inactive-member denial,
denial of ungranted public-table writes, private helper ownership, anon grant
behavior, and the recordings table's lack of client access. All seven public
tables must enable and force RLS. `storage-rls.sql`, included by `rls.sql` and
the hosted helper, checks the private bucket, owning Reader writes, member
reads, non-member/non-owner/anon denial, pending media, removed Readers, and
idempotent publication. Temporary broad policies prove that this bucket's
restrictive boundaries still deny access. All fixtures and temporary grants
roll back. `story-deletion.sql` separately checks Reader-only soft-delete and
restore, role denials, the publish/expiry race, queue grants, due-time
eligibility, shared-path exclusion, leases, requeue, retention, and the
bytes-deleted finish gate. `story-multishelf.sql` prints one PASS notice for
each Parent unlink, cross-Bookshelf denial, last-link restore, and Reader
global-delete case; it verifies that removing one link preserves the Story and
media for the other Bookshelf. `story-bookshelf-picker.sql` checks publishing
one Story to three active Reader Bookshelves, retry idempotency, and rejection
of non-member, pending, removed, and other-Reader targets, plus links to a
Story with a pending deletion. `story-title-owner.sql` checks that only the
owning Reader can change a Story title; Parent and other-Reader updates affect
zero rows, and no other Story column is updatable.

## Existing local Supabase stack

Use the existing-stack helper when a local Supabase stack is already running.
From the repository root:

```sh
supabase start
supabase db reset
./scripts/test-supabase-rls.sh
```

This helper requires Docker, the Supabase CLI, and `psql`. It runs
`supabase/tests/rls.sql`, `story-deletion.sql`, `story-multishelf.sql`, and
`story-bookshelf-picker.sql`
against `127.0.0.1:54322` by default; set
`SUPABASE_TEST_DATABASE_URL` to select a different local test database. Do not
run `supabase db reset` against a hosted project.

The cloud-deletion worktree adds publish/expiry, soft-delete/restore, lease,
requeue, and multi-Bookshelf cases to these SQL files. They still require a
local PostgreSQL/Supabase test database; the Docker-backed SQL suite was not
run for this pass.

## Direct disposable PostgreSQL container

Use the standalone helper when the Supabase CLI stack cannot start:

```sh
./scripts/test-supabase-rls-docker.sh
```

It starts `public.ecr.aws/supabase/postgres:17.11.0.004` on host port 54322,
waits for PostgreSQL and the `supabase_auth_admin` role, assigns a synthetic
local password, and applies GoTrue v2.197.0 auth migrations with a synthetic
JWT secret plus `API_EXTERNAL_URL` / `GOTRUE_SITE_URL`. It publishes the
database on host port 54322 and gives the GoTrue container a
`host.docker.internal` host-gateway entry so it can reach that published port.
It also runs the migration entrypoint from pinned `supabase/storage-api:v1.74.0`
to install the actual Storage schema without starting the Storage API.
It then applies repository migrations in filename order,
`supabase/seed.sql`, and this directory's `rls.sql`, `story-deletion.sql`,
`story-multishelf.sql`, and `story-bookshelf-picker.sql`, all with
`ON_ERROR_STOP`. The script checks that every public table has RLS enabled and
forced, then removes its container on exit. Set
`SUPABASE_RLS_CONTAINER_NAME` to use another container name. It refuses to
reuse a container name that already exists.

## Hosted check

The operator must explicitly supply `SUPABASE_PROJECT_REF` and privately provide
`SUPABASE_ACCESS_TOKEN` to `scripts/test-supabase-rls-hosted.sh`. It checks public
RLS/helper/grant metadata and runs `rls.sql` (including `storage-rls.sql` via
`\ir`), `story-deletion.sql`, `story-multishelf.sql`, and
`story-bookshelf-picker.sql` with synthetic fixtures
that roll back. Hosted has no `seed.sql` applied, so the script inlines
`supabase/seed.sql` right after each suite's opening `BEGIN;`; the seed rows
roll back with the suite and are never left on hosted. It never prints raw Management API responses. The exact
migration-history repair, deployment, and verification steps are in
[Hosted steps for Zidane](../README.md#hosted-steps-for-zidane).

## Preview attempt on 2026-10-16

Docker is installed but its daemon/socket is unavailable in this sandbox, so
the direct-container suite could not execute. Local PostgreSQL socket creation
is also denied. The new 0006 Storage/publishing and 0008 cloud-deletion policies
still need live RLS verification; the recorded passing runs below predate them.

## Prior live result recorded 2026-10-15

The direct-container check **passed** in the recorded run (2026-10-15 19:04 ET) with exit 0
and `ON_ERROR_STOP`: 75 GoTrue auth migrations, `migrations/0001_init.sql`,
`seed.sql`, and `tests/rls.sql` completed. All five public tables reported
`relrowsecurity = true` and `relforcerowsecurity = true`.

The `supabase start` path using Supabase CLI 2.121.0 failed in that run with
`DbSetupError` / database container exit 1 (earlier attempts also saw a
Realtime migration timeout, including with `-x realtime`).

## Latest worktree attempt (2026-10-15 21:12:48 ET, exit 0)

A first attempt from inside the Codex sandbox exited 126 (Docker socket
`operation not permitted` in that sandbox only). Re-run directly on the box,
`./scripts/test-supabase-rls-docker.sh` **passed** with exit 0: migrations,
seed, and `tests/rls.sql` applied with `ON_ERROR_STOP`, and all five public
tables (bookshelf_members, bookshelves, recordings, stories,
story_bookshelves) report `relrowsecurity = t` and `relforcerowsecurity = t`.
This is a local Postgres container, not the hosted Supabase project.
