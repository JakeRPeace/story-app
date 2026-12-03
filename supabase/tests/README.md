# Supabase RLS verification

The synthetic RLS suite uses only invented accounts and metadata. It covers
exact Parent and Reader visibility, non-member and inactive-member denial,
denial of ungranted public-table writes, private helper ownership, anon grant
behavior, and the recordings table's lack of client access. All public tables
must enable and force RLS; the current schema has fourteen. `storage-rls.sql`, included by `rls.sql` and
the hosted helper, checks the private bucket, owning Reader writes, member
reads, non-member/non-owner/anon denial, pending media, removed Readers, and
idempotent publication. Temporary broad policies prove that this bucket's
restrictive boundaries still deny access. All fixtures and temporary grants
roll back. `story-deletion.sql` separately checks creator soft-delete and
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
zero rows, and no other Story column is updatable. `story-parent-recording.sql`
covers 0011 owner reservation/media/publication, multiple owned shelves,
idempotent retry, nonowner Parent denial, Reader cross-creator denial, and
preserved Reader-only title update policy. The private-helper inventory
expects eleven helpers after 0011. `story-creator-delete-restore.sql` checks
the 0016 any-role creator permission, active membership and link requirements,
restore cutoffs and leases, audit and list privacy, 30-day requeue clamping,
and tombstoned Story and media visibility.

`story-selection-metadata.sql` checks 0018: the Book Reading / Personal Story
selection stored by the publish RPC (normalized Book title, author and prompt),
rejection of an invalid story_type and over-long details, Book fields ignored
for Personal Stories, first-published-wins retries, callers without the new
arguments, and a single SECURITY DEFINER signature for authenticated only.

`mux-story-selection.sql` checks 0019: `prepare_mux_story_upload` stores the
normalized Book/Personal selection on the reservation (first-prepared wins on
retry, invalid types and over-long details rejected, callers without selection
arguments default to personal), `finalize_mux_story_upload` writes it onto the
Mux Story, the replaced signatures keep their grants (authenticated prepare,
service_role-only finalize), and the selection helper and columns are not
client-callable or client-writable.

`mux-story-segments.sql` checks 0020: `prepare_mux_story_upload` fixes the segment
count on first prepare (a different or missing count on retry is denied, 0 and 21
rejected, no count keeps the single-asset reservation), the replaced Mux function
signatures keep their grants, `story_mux_segments` is forced-RLS and has no client
privileges, `finalize_mux_story_upload` publishes the Story and its Bookshelf links
once and only when every segment is ready (partial readiness only reports
processing, duplicate and redelivered events are idempotent), one errored segment
fails the whole upload and a replaced segment can complete it, the 30 minute cap
applies to the sum of segment durations, reservations prepared before 0020 and
one-segment uploads still publish with a recordings row, the cleanup read sees every
segment's upload and asset, and an expired reservation is queued and cascades its
segment rows.

`reader-invitations.sql` checks invitation lifecycle and active Parent
authorization, Bookshelf-scoped acceptance, token rejection and retry
idempotency, resend staging/finalization/discard behavior (including token
acceptance while staged, reused-stage protection, and expired-state restoration),
invitation-row privacy, denied client writes, and Parent-scoped Reader listing.
It also covers rate-limit loops, active-Parent checks, mixed own/foreign
Bookshelf requests, acceptance on a shelf where the invitee is already a
Parent, expired staged-link cleanup, and confirming that a removed Reader loses
Story access. It runs in a transaction and rolls back its fixtures.

`reader-invitation-limits.sql` checks the pseudonymous send-event ledger, rolling
Parent and recipient budgets, resend cooldown, batch rollover, retry/discard
refunds, client-role denial, and closed-invitation purge retention. The ledger
stores a keyed HMAC of the normalized address. Thirty days is a placeholder
pending A-08 review; migration 0015 documents the `pg_cron` purge example.

The direct Docker runner also calls `scripts/test-reader-invitations-parallel.sh`
after the SQL suites. It checks concurrent create and resend caps against the
same disposable PostgreSQL container. It is not a top-level SQL suite and is
not sent to the hosted SQL helper.

`parent-setup.sql` covers private profile reads/updates, the atomic Child and
Bookshelf creation RPC, contextual Child visibility, rejection before profile
completion, and idempotent Story reuse by adding availability links without
copying Story or media rows. Cross-family Bookshelf links and Stories pending
deletion are denied. It runs after migration 0012. The private-helper inventory
expects twelve helpers after 0012 and thirteen after 0016 (the audit trigger
adds one private helper).
The [Roadmap 9 report](../../docs/testing/parent-setup-2026-10-17.md) records
the current app checks and the unavailable local Docker SQL run.

## Existing local Supabase stack

Use the existing-stack helper when a local Supabase stack is already running.
From the repository root:

```sh
supabase start
supabase db reset
./scripts/test-supabase-rls.sh
```

This helper requires Docker, the Supabase CLI, and `psql`. It discovers every
current top-level `supabase/tests/*.sql` suite, excluding `storage-rls.sql`
which runs through `rls.sql`. This includes deletion, multishelf, picker,
title-owner, parent-setup, and migration assertions. It runs against `127.0.0.1:54322` by default; set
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
It then applies every current repository migration in filename order,
reapplies 0010 immediately at its place in that order, and runs
`migration-0010-idempotent.sql` before later migrations. It then applies
`supabase/seed.sql` and discovers all top-level SQL suites, including
`story-title-owner.sql`, `parent-setup.sql`, and any new migration validation,
with `ON_ERROR_STOP`.
Replaying 0010 before later migrations preserves any newer RPC replacements. The script checks that every public table has RLS enabled and
forced, then removes its container on exit. Set
`SUPABASE_RLS_CONTAINER_NAME` to use another container name. It refuses to
reuse a container name that already exists.

## Hosted check

The operator must explicitly supply `SUPABASE_PROJECT_REF` and privately provide
`SUPABASE_ACCESS_TOKEN` to `scripts/test-supabase-rls-hosted.sh`. Never use shell
tracing or print these values. The default and `--read-only` modes send only
read-only Management API database queries. They inspect public RLS, private
helper ownership/SECURITY DEFINER/search paths, client grants, private bucket
configuration, migration versions, cleanup RPC counts, and aggregate pg_cron
schedule metadata. They do not run fixture suites, replay migrations, invoke
functions, read Vault values, or prove a successful scheduled sweep. Missing
cron metadata is reported as unavailable; an external scheduler requires
separate evidence. A metadata-only exit 0 is not a behavioral readiness pass.

```sh
./scripts/test-supabase-rls-hosted.sh --read-only
```

Only an operator authorized to run synthetic transactional fixtures should use:

```sh
./scripts/test-supabase-rls-hosted.sh --run-synthetic-suites
```

That mode runs the same discovered suites as local, including storage through
`rls.sql`. The helper inlines `supabase/seed.sql` after each behavioral suite's
opening `BEGIN;` so fixtures roll back with the suite. `migration-*.sql` files
are metadata-only assertions without seed injection; they do not reapply a
migration. Every behavioral suite must have an opening `BEGIN;` and closing
`ROLLBACK;`. Keep read-only inspection SQL under `verification/`, outside the
automatically discovered fixture suite directory. Raw API responses and token
values are never printed; the token is passed to curl over stdin.

All three runners accept `--list-suites` without requiring a database or auth.
Run offline helper regressions with:

```sh
./scripts/test-supabase-rls-helpers.sh
```

The regressions use only synthetic mocked HTTP responses; they verify suite
and future-migration discovery, Storage include expansion, seed placement,
read-only default, explicit fixture opt-in, metadata failure handling, and
response/token redaction. They do not execute SQL. See the
[2026-10-17 readiness inspection](../../docs/testing/hosted-readiness-2026-10-17.md)
for current evidence and blockers. Older recorded hosted 0009 status is
historical, not a live migration inspection.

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
