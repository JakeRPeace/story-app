import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditRepoRoot, auditRlsInventory } from './check-rls-inventory.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const CHECK_SCRIPT = resolve(SCRIPT_DIR, 'check-rls-inventory.mjs');
const APP_DIR = resolve(SCRIPT_DIR, '../apps/app');

function makeRlsSql(expectedTables, anonSelectTables) {
  const arrayEntries = expectedTables.map((t) => `    '${t}'`).join(',\n');
  const anonLines = anonSelectTables
    .map((t, idx) => `${idx === 0 ? '  IF' : '     OR'} has_table_privilege('anon', '${t}', 'SELECT')`)
    .join('\n');

  return `
\\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
  expected_tables text[] := ARRAY[
${arrayEntries}
  ];
BEGIN
${anonLines} THEN
    RAISE EXCEPTION 'Expected anon to have no public table SELECT grants';
  END IF;
END
$$;
ROLLBACK;
`;
}

// 1. Reproduces commit 4b2c4a4 (fixed in b1a6a60):
// 0024_story_prompt_quota.sql creates public.story_prompt_requests with ENABLE + FORCE RLS,
// while supabase/tests/rls.sql omits it from expected_tables and the anon SELECT chain.
{
  const migrations = [
    {
      name: '0001_init.sql',
      sql: `
        create table public.stories (id uuid primary key);
        alter table public.stories enable row level security;
        alter table public.stories force row level security;
      `,
    },
    {
      name: '0024_story_prompt_quota.sql',
      sql: `
        create table public.story_prompt_requests (
          id bigint generated always as identity primary key,
          user_id uuid not null,
          created_at timestamptz not null default now()
        );
        alter table public.story_prompt_requests enable row level security;
        alter table public.story_prompt_requests force row level security;
        revoke all on table public.story_prompt_requests from public, anon, authenticated;
        grant all on table public.story_prompt_requests to service_role;
      `,
    },
  ];

  const preFixRls = makeRlsSql(['stories'], ['public.stories']);
  const failed = auditRlsInventory(migrations, preFixRls);
  assert.deepEqual(
    failed.violations.map((v) => [v.rule, v.table]),
    [
      ['missing-expected-table', 'story_prompt_requests'],
      ['missing-anon-select-check', 'story_prompt_requests'],
    ]
  );
  assert.match(failed.violations[0].message, /public\.story_prompt_requests/);
  assert.match(failed.violations[0].message, /0024_story_prompt_quota\.sql/);
  assert.match(failed.violations[0].message, /expected_tables/);
  assert.match(failed.violations[1].message, /anon SELECT/);

  const fixedRls = makeRlsSql(
    ['stories', 'story_prompt_requests'],
    ['public.stories', 'public.story_prompt_requests']
  );
  const passed = auditRlsInventory(migrations, fixedRls);
  assert.deepEqual(passed.violations, []);
}

// 2. Partial fix (like c3629c4 for mux_webhook_events): listed in expected_tables
// but omitted from the anon SELECT privilege chain.
{
  const migrations = [
    {
      name: '0013_mux_finalization.sql',
      sql: `
        create table public.mux_webhook_events (event_id text primary key);
        alter table public.mux_webhook_events enable row level security;
        alter table public.mux_webhook_events force row level security;
      `,
    },
    {
      name: '0001_init.sql',
      sql: `
        create table public.stories (id uuid primary key);
        alter table public.stories enable row level security;
        alter table public.stories force row level security;
      `,
    },
  ];

  const partialRls = makeRlsSql(['stories', 'mux_webhook_events'], ['public.stories']);
  const failed = auditRlsInventory(migrations, partialRls);
  assert.deepEqual(
    failed.violations.map((v) => [v.rule, v.table]),
    [['missing-anon-select-check', 'mux_webhook_events']]
  );
  assert.match(
    failed.violations[0].message,
    /has_table_privilege\('anon', 'public\.mux_webhook_events', 'SELECT'\)/
  );
}

// 3. DROP TABLE removes table from active inventory; stale entries in rls.sql fail.
{
  const migrations = [
    {
      name: '0001_create.sql',
      sql: `
        create table public.kept_table (id int);
        alter table public.kept_table enable row level security;
        alter table public.kept_table force row level security;

        create table public.legacy_table (id int);
        alter table public.legacy_table enable row level security;
        alter table public.legacy_table force row level security;
      `,
    },
    {
      name: '0002_drop.sql',
      sql: `
        drop table if exists public.legacy_table cascade;
      `,
    },
  ];

  const cleanRls = makeRlsSql(['kept_table'], ['public.kept_table']);
  assert.deepEqual(auditRlsInventory(migrations, cleanRls).violations, []);

  const staleRls = makeRlsSql(
    ['kept_table', 'legacy_table'],
    ['public.kept_table', 'public.legacy_table']
  );
  const failed = auditRlsInventory(migrations, staleRls);
  assert.deepEqual(
    failed.violations.map((v) => [v.rule, v.table]),
    [
      ['stale-expected-table', 'legacy_table'],
      ['stale-anon-select-check', 'legacy_table'],
    ]
  );
  assert.match(failed.violations[0].message, /remove 'legacy_table'/);
}

// 4. ALTER TABLE RENAME TO, RENAME COLUMN (ignored), and SET SCHEMA.
{
  const migrations = [
    {
      name: '0001_init.sql',
      sql: `
        create table public.old_notes (id int, body text);
        alter table public.old_notes enable row level security;
        alter table public.old_notes force row level security;

        create table public.moved_private (id int);
        alter table public.moved_private enable row level security;
        alter table public.moved_private force row level security;
      `,
    },
    {
      name: '0002_alter.sql',
      sql: `
        alter table public.old_notes rename column body to content;
        alter table public.old_notes rename to family_notes;
        alter table public.moved_private set schema private;
      `,
    },
  ];

  const validRls = makeRlsSql(['family_notes'], ['public.family_notes']);
  assert.deepEqual(auditRlsInventory(migrations, validRls).violations, []);

  const oldNameRls = makeRlsSql(['old_notes'], ['public.old_notes']);
  const failed = auditRlsInventory(migrations, oldNameRls);
  assert.deepEqual(
    failed.violations.map((v) => [v.rule, v.table]),
    [
      ['missing-expected-table', 'family_notes'],
      ['missing-anon-select-check', 'family_notes'],
      ['stale-expected-table', 'old_notes'],
      ['stale-anon-select-check', 'old_notes'],
    ]
  );
}

// 5. Quoted identifiers, IF NOT EXISTS, UNLOGGED, temp tables, and non-public schemas.
{
  const migrations = [
    {
      name: '0001_edge_cases.sql',
      sql: `
        create temp table scratch_a (id int);
        create temporary table scratch_b (id int);
        create table pg_temp.scratch_c (id int);
        create table private.internal_audit (id int);
        create table auth.custom_tokens (id int);

        create table if not exists "public"."CustomItems" (id int);
        alter table "public"."CustomItems" enable row level security, force row level security;
        -- Second IF NOT EXISTS must not wipe RLS flags.
        create table if not exists "public"."CustomItems" (id int);

        create unlogged table cache_entries (id int);
        alter table cache_entries enable row level security;
        alter table cache_entries force row level security;
      `,
    },
  ];

  const rls = makeRlsSql(
    ['CustomItems', 'cache_entries'],
    ['public."CustomItems"', 'public.cache_entries']
  );
  const result = auditRlsInventory(migrations, rls);
  assert.deepEqual(result.violations, []);
  assert.deepEqual(
    result.publicTables.map((t) => t.name),
    ['CustomItems', 'cache_entries']
  );
}

// 6. ENABLE ROW LEVEL SECURITY and FORCE ROW LEVEL SECURITY enforcement (and DISABLE/NO FORCE).
{
  const migrations = [
    {
      name: '0001_rls_flags.sql',
      sql: `
        create table public.no_rls (id int);

        create table public.no_force (id int);
        alter table public.no_force enable row level security;

        create table public.disabled_later (id int);
        alter table public.disabled_later enable row level security;
        alter table public.disabled_later force row level security;
      `,
    },
    {
      name: '0002_regress.sql',
      sql: `
        alter table public.disabled_later no force row level security;
      `,
    },
  ];

  const rls = makeRlsSql(
    ['no_rls', 'no_force', 'disabled_later'],
    ['public.no_rls', 'public.no_force', 'public.disabled_later']
  );
  const failed = auditRlsInventory(migrations, rls);
  assert.deepEqual(
    failed.violations.map((v) => [v.rule, v.table]),
    [
      ['missing-enable-rls', 'no_rls'],
      ['missing-force-rls', 'no_rls'],
      ['missing-force-rls', 'no_force'],
      ['missing-force-rls', 'disabled_later'],
    ]
  );
  assert.match(failed.violations[0].message, /ENABLE ROW LEVEL SECURITY/);
  assert.match(failed.violations[1].message, /FORCE ROW LEVEL SECURITY/);
}

// 7. Commented-out lines in rls.sql do not satisfy the inventory.
{
  const migrations = [
    {
      name: '0001_init.sql',
      sql: `
        create table public.stories (id int);
        alter table public.stories enable row level security;
        alter table public.stories force row level security;
        create table public.hidden_table (id int);
        alter table public.hidden_table enable row level security;
        alter table public.hidden_table force row level security;
      `,
    },
  ];

  const commentedRls = `
DO $$
DECLARE
  expected_tables text[] := ARRAY[
    'stories'
    -- , 'hidden_table'
  ];
BEGIN
  IF has_table_privilege('anon', 'public.stories', 'SELECT')
     -- OR has_table_privilege('anon', 'public.hidden_table', 'SELECT')
  THEN
    RAISE EXCEPTION 'Expected anon to have no public table SELECT grants';
  END IF;
END
$$;
`;
  const failed = auditRlsInventory(migrations, commentedRls);
  assert.deepEqual(
    failed.violations.map((v) => [v.rule, v.table]),
    [
      ['missing-expected-table', 'hidden_table'],
      ['missing-anon-select-check', 'hidden_table'],
    ]
  );
}

// 8. Current repo passes, CLI is cwd-independent, and --root works on external trees.
{
  const live = auditRepoRoot();
  assert.equal(live.violations.length, 0);
  assert.ok(live.publicTables.length >= 17, `Expected >=17 public tables, got ${live.publicTables.length}`);

  const cli = spawnSync(process.execPath, [CHECK_SCRIPT], {
    cwd: APP_DIR,
    encoding: 'utf8',
  });
  assert.equal(cli.status, 0, cli.stderr || cli.stdout);
  assert.match(cli.stdout, /RLS inventory check passed/);

  const tempRoot = mkdtempSync(join(tmpdir(), 'rls-inventory-test-'));
  try {
    mkdirSync(join(tempRoot, 'supabase/migrations'), { recursive: true });
    mkdirSync(join(tempRoot, 'supabase/tests'), { recursive: true });
    writeFileSync(
      join(tempRoot, 'supabase/migrations/0001_init.sql'),
      `
        create table public.stories (id int);
        alter table public.stories enable row level security;
        alter table public.stories force row level security;
        create table public.story_prompt_requests (id int);
        alter table public.story_prompt_requests enable row level security;
        alter table public.story_prompt_requests force row level security;
      `
    );
    writeFileSync(
      join(tempRoot, 'supabase/tests/rls.sql'),
      makeRlsSql(['stories'], ['public.stories'])
    );

    const failCli = spawnSync(process.execPath, [CHECK_SCRIPT, '--root', tempRoot], {
      cwd: APP_DIR,
      encoding: 'utf8',
    });
    assert.equal(failCli.status, 1, 'Expected --root check to fail on missing table');
    assert.match(failCli.stderr, /public\.story_prompt_requests/);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

console.log('Passed: RLS inventory check fixtures and CLI checks.');
