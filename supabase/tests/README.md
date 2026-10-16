# Supabase RLS verification

The synthetic RLS suite uses only invented accounts and metadata. It covers
exact Parent and Reader visibility, non-member and inactive-member denial,
client write denial on all five public tables, private helper ownership, anon
grant behavior, and the recordings table's lack of client access.

## Existing local Supabase stack

Use the existing-stack helper when a local Supabase stack is already running.
From the repository root:

```sh
supabase start
supabase db reset
./scripts/test-supabase-rls.sh
```

This helper requires Docker, the Supabase CLI, and `psql`. It runs
`supabase/tests/rls.sql` against `127.0.0.1:54322` by default; set
`SUPABASE_TEST_DATABASE_URL` to select a different local test database. Do not
run `supabase db reset` against a hosted project.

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
It then applies repository migrations in filename order,
`supabase/seed.sql`, and this directory's `rls.sql`, all with
`ON_ERROR_STOP`. The script checks that every public table has RLS enabled and
forced, then removes its container on exit. Set
`SUPABASE_RLS_CONTAINER_NAME` to use another container name. It refuses to
reuse a container name that already exists.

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
