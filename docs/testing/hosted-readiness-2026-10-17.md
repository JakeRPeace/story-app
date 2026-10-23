# Hosted readiness inspection — 2026-10-17

Production gate remains **closed**. Keep Mux uploads **off** and use synthetic
accounts, metadata, and media only. This worker changed verification tooling;
it did not commit, push, merge, deploy, configure secrets/schedules, mutate
hosted data, edit migrations, or change app code. Existing uncommitted docs and
other workers' app/migration edits remain owned by their respective workers.

## Evidence recorded in this checkout

| Check | Result | Meaning |
| --- | --- | --- |
| Static schema and helpers through 0010 | Inspected | Seven public tables; RLS enabled/forced, restrictive private Storage boundaries, publish-only Story/link insertion, title-only updates, local-only notes. Source inspection does not establish deployment. |
| Concurrent 0011 Parent recording migration | Inspected as it appeared | Adds `private.can_current_user_record_to_bookshelf`, replaces publish/media predicates and RPCs; no extra public table. Owned by recipient worker. All current migrations are discovered by the container runner. |
| Shell syntax (`bash -n` on each `scripts/test-supabase-rls*.sh`) | Passed | No database or HTTP requests. |
| `./scripts/test-supabase-rls-helpers.sh` | Passed | Offline mocked checks: all current suites and future migration discovery, Storage include, transactional seed, rejection of unsupported psql directives/missing rollback, read-only default, explicit fixture opt-in, unknown metadata failure, token/raw-response redaction. No live SQL executed. |
| Both Edge Function entrypoints, `deno check` | Passed | `story-cleanup/index.ts` and `mux-upload/index.ts`. |
| `deno test supabase/functions` | 22 passed, 0 failed | Mocked handler tests; no real Storage deletion, Mux request, deployment, or scheduled run. |
| Existing-stack SQL runner | Blocked, exit 127 | Supabase CLI not on PATH. `psql`, Docker client, Deno, curl, and jq are available. |
| Disposable-container SQL runner | Blocked, exit 1 | Docker daemon/socket unavailable. Prior outside-sandbox denial was supplied in the task; this worker did not change permissions or retry escalation. |
| Direct `psql -X -w` to local port 54322 | Blocked, exit 2 | A local database connection could not be established; no SQL assertions executed. The restricted environment supplied no useful error detail. |
| Hosted `--read-only` | Blocked, exit 2 before HTTP | No configured project ref or Management API token in this worker environment; no local project-link or CLI token file found at checked standard paths. |
| Available configured tools | Inspected | No callable Supabase SQL/Management connector; available generic web and unrelated app tools do not establish a Supabase session. No credentials or auth values printed. |

**Live hosted evidence obtained: none.** Previously recorded hosted `0009` is
historical only. No claim is made about the live migration version, schema,
functions, secrets, schedules, or current Mux switch. The local configuration
requests `verify_jwt = false` for `story-cleanup` (handler checks user JWT or
cron secret), and `verify_jwt = true` for `mux-upload`; deployed settings remain
unverified. Local app integration testing belongs to the root coordinator.

## Verification coverage and 0010 idempotence

All three runners discover every top-level `supabase/tests/*.sql` file at run
time. `storage-rls.sql` is excluded from standalone discovery because `rls.sql`
includes it inside its transaction. The baseline set is:

- `rls.sql`, including Storage private-bucket boundaries, upload publication,
  retries, cross-user denials, and 21-segment rejection;
- `story-deletion.sql`;
- `story-multishelf.sql`;
- `story-bookshelf-picker.sql`;
- `story-title-owner.sql`;
- `migration-0010-idempotent.sql`;
- `story-parent-recording.sql`, added by this worker for 0011: owner reservation,
  private media insert/read, two-owned-shelf publication without a membership
  row, idempotent legacy retry, nonowner Parent reservation/target denial,
  Reader cross-creator visibility/media/publication denial, and preservation
  of the existing Reader-only title update policy;
- `recipient-parent-recording.sql`, added by the recipient worker, which covers
  mixed owner/Reader destinations, publication atomicity/retries, creator title
  editing through an active Reader membership, and unrelated Parent denial;
- any additional top-level migration/behavior suite added later.

List the exact current set without services or credentials:

```sh
./scripts/test-supabase-rls.sh --list-suites
./scripts/test-supabase-rls-docker.sh --list-suites
./scripts/test-supabase-rls-hosted.sh --list-suites
```

Migration 0010 uses guarded note-column handling, `DROP POLICY IF EXISTS`,
`CREATE OR REPLACE` for the existing RPC signatures, repeatable REVOKE/GRANT,
and `DROP COLUMN IF EXISTS`. The disposable runner now applies it twice
**at its position in migration order**, checks its assertions, then applies
later migrations. Reapplying 0010 after 0011 would overwrite newer RPC bodies;
that ordering bug is removed. Final suite discovery checks the resulting
latest schema again. Existing-stack and hosted runners run assertions only;
they never reapply 0010. Passing assertions alone would not prove that a second
migration application succeeded.

The strengthened 0010 assertions inspect all existing Story columns for
client INSERT privileges, anon INSERT denial, absence of INSERT/ALL policies
and `note`, both RPC signatures/return types, SECURITY DEFINER, empty search
paths, authenticated EXECUTE, and anon EXECUTE denial. There is no SQL execution
result for these assertions yet. 0010 behavior remains covered by publication,
retry, title-owner, and Storage suites once a database runtime is available.

Read-only inspection additionally checks the eleven current private helper
names for SECURITY DEFINER, empty search paths and BYPASSRLS owners, and
requires `story-media` to be private with 52,428,800-byte limit and only
`video/mp4`. Metadata success must not be treated as a behavioral suite pass.

## Cleanup scheduling review

Source migration 0008 replaces metadata-only expiry deletion with tombstone
queueing, a 30-day Story undo window, due-time claims, five-minute leases,
retry/abandon/requeue, shared-path protection, and a bytes-deleted finish gate.
`story-cleanup` accepts inline deletion as scheduling only. An authorized
sweep enqueues expired reservations, claims up to 25 due rows, removes provider
bytes, finishes metadata only after confirmation, and purges completed
queue rows after 30 days. Storage-only synthetic cleanup works without Mux
credentials; known Mux identifiers without credentials remain unfinished.
Mocked tests cover these boundaries, including provider failures and paging.

No migration installs pg_cron/pg_net or creates the documented 15-minute
schedule. An operator must provision the Edge Function secret and a scheduler
using `x-story-cleanup-cron-secret`; an ordinary service-role bearer alone is
rejected by the handler. The read-only query in
`supabase/tests/verification/hosted-metadata.sql` reports migration versions,
cleanup RPC/private helper counts, pg_net presence, and aggregate counts of
pg_cron jobs targeting `story-cleanup`, active `*/15 * * * *` schedules, header
references and sweep-body references. It never returns scheduler command text,
Vault values, headers, URLs, function bodies or application rows. Missing cron
metadata does not rule out an external scheduler. Matching counts do not prove
correct credentials, delivery, deployed handler version or successful cleanup.

## Concrete reviewable rollout — commands prepared, not executed

First obtain an authorized operator session on the intended **synthetic preview**
project. Supply `SUPABASE_PROJECT_REF` and `SUPABASE_ACCESS_TOKEN` privately;
do not echo them, enable shell tracing, paste env files, or capture raw API
responses in reports. Pin/install the approved CLI using the project's normal
operator process. No host permission changes are part of this rollout.

Run the safe local helpers and current SQL verification on a machine with a
working disposable Docker runtime:

```sh
./scripts/test-supabase-rls-helpers.sh
./scripts/test-supabase-rls-docker.sh
deno check supabase/functions/story-cleanup/index.ts supabase/functions/mux-upload/index.ts
deno test supabase/functions
```

Inspect hosted metadata and migration history before considering any write:

```sh
./scripts/test-supabase-rls-hosted.sh --read-only
supabase link --project-ref "$SUPABASE_PROJECT_REF"
supabase migration list --linked
supabase functions list --project-ref "$SUPABASE_PROJECT_REF"
supabase db push --linked --dry-run
```

`link` updates local CLI configuration only. Compare history and dry-run output
against **every current migration**, including the recipient worker's 0011 and
any later file present at review time. Resolve any history discrepancy before
push; do not blindly mark migrations applied based on old 0009 notes. Review
0010's permanent removal of `stories.note` and confirm the intended note
retention policy before applying it. Retain only sanitized migration/function
metadata and the reviewed pending-file list in the rollout record.

After the operator reviews that exact pending list, the schema/function steps
for the approved synthetic project are:

```sh
supabase db push --linked
supabase functions deploy story-cleanup --project-ref "$SUPABASE_PROJECT_REF"
./scripts/test-supabase-rls-hosted.sh --read-only
./scripts/test-supabase-rls-hosted.sh --run-synthetic-suites
```

These last commands are future hosted writes/fixture tests and were **not** run.
The explicit suite mode uses synthetic seed rows within rollback transactions;
metadata-only `migration-*.sql` assertions receive no seed. It never replays
migration SQL. Current hosted/default mode performs read-only database queries
only. Keep `MUX_UPLOAD_ENABLED` off or unset; any value other than `on` disables
Mux upload creation. Preserve the production build gate; this plan does not
require deploying/enabling Mux uploads.

Privately provision `STORY_CLEANUP_CRON_SECRET` for the function and the matching
scheduler credential. Apply the documented scheduler SQL only after reviewing
its destination and secret reference; use the concrete 15-minute pg_cron/pg_net
example in [Supabase cleanup instructions](../../supabase/README.md), or record
an equivalent authorized external scheduler. Never output Vault decrypted
values or credential-bearing job commands. Verify deployed `story-cleanup`
gateway config and function revision, rejection of missing/wrong cron headers,
a successful authorized synthetic sweep, expected synthetic object removal,
and the metadata finish gate. Do not invoke deletion against existing hosted
user data. Record redacted counts/status and timestamps separately from SQL
suite results.

## Missing evidence / exact blockers

1. Working local Supabase/Docker database: current migrations, 0010 reapplication,
   Storage schema and **all current** SQL suites have not executed here.
2. An authorized hosted Management API/CLI session and selected project: no live
   history/schema/grant/bucket/helper metadata was obtained.
3. The new 0011 Parent-recording suite and eleven-helper RLS expectations are
   present but unexecuted. Review them against the recipient worker's final
   migration before running the entire current SQL suite.
4. Reviewed hosted pending migration list and dry run; actual application of
   0010/0011 (or any other missing migration) remains unknown.
5. Deployed Edge Function revision and gateway configuration, private secret
   presence, actual Mux disabled state, and production gate evidence.
6. Active scheduler destination/cadence/authentication and a timestamped
   successful synthetic scheduled sweep, provider-byte removal, shared-path
   preservation, retries and finish-gate evidence. No schedule was inspected live.
7. Root coordinator's current integrated app tests and remaining physical-device
   checks, tracked independently in the local baseline and readiness checklist.

Changed files owned by this worker: the three RLS runner scripts, new common
and offline-regression helpers, `supabase/tests/migration-0010-idempotent.sql`,
`supabase/tests/verification/hosted-metadata.sql`, `supabase/tests/rls.sql`,
`supabase/tests/story-parent-recording.sql`, `supabase/tests/README.md`, and
this report. Progress/coordination notes are under `/tmp/story-agents/`; the
root coordinator owns shared `progress.md` updates.
