import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditMigrations, auditMigrationsDir } from './check-definer-privileges.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const CHECK_SCRIPT = resolve(SCRIPT_DIR, 'check-definer-privileges.mjs');
const APP_DIR = resolve(SCRIPT_DIR, '../apps/app');

// 1. Real past leak from 6311771^ (PR #55, supabase/migrations/0008_story_cloud_delete.sql):
// four SECURITY DEFINER deletion RPCs granted EXECUTE to `anon, authenticated` after revoking `public, anon`.
const pr55PreFixSql = `
create or replace function public.request_story_deletion(target_story_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin return target_story_id; end;
$$;
create or replace function public.restore_story_deletion(target_story_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin end;
$$;
create or replace function public.unlink_story_from_bookshelf(target_story_id uuid, target_bookshelf_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin end;
$$;
create or replace function public.restore_story_bookshelf_link(target_story_id uuid, target_bookshelf_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin end;
$$;
revoke all on function public.request_story_deletion(uuid), public.restore_story_deletion(uuid),
  public.unlink_story_from_bookshelf(uuid, uuid), public.restore_story_bookshelf_link(uuid, uuid)
  from public, anon;
grant execute on function public.request_story_deletion(uuid), public.restore_story_deletion(uuid),
  public.unlink_story_from_bookshelf(uuid, uuid), public.restore_story_bookshelf_link(uuid, uuid)
  to anon, authenticated;
`;

const pr55FixedSql = pr55PreFixSql.replace('to anon, authenticated;', 'to authenticated;');

{
  const failed = auditMigrations([{ name: '0008_story_cloud_delete.sql', sql: pr55PreFixSql }]);
  assert.equal(failed.violations.length, 4);
  assert.deepEqual(
    failed.violations.map((v) => [v.rule, v.sig]),
    [
      ['anon-execute', 'public.request_story_deletion(uuid)'],
      ['anon-execute', 'public.restore_story_deletion(uuid)'],
      ['anon-execute', 'public.unlink_story_from_bookshelf(uuid, uuid)'],
      ['anon-execute', 'public.restore_story_bookshelf_link(uuid, uuid)'],
    ]
  );
  for (const v of failed.violations) {
    assert.match(v.message, /0008_story_cloud_delete\.sql/);
    assert.match(v.message, /REVOKE ALL ON FUNCTION .* FROM anon;/);
  }

  const passed = auditMigrations([{ name: '0008_story_cloud_delete.sql', sql: pr55FixedSql }]);
  assert.deepEqual(passed.violations, []);
}

// 2. PR #81 (af46ab8 / ae3747f) list_my_story_deletions() PUBLIC/DROP+CREATE semantics:
// CREATE OR REPLACE preserves existing ACLs, whereas DROP + CREATE resets EXECUTE to PUBLIC.
const listDeletions0016 = `
create or replace function public.list_my_story_deletions()
returns table (story_id uuid, title text)
language sql stable security definer set search_path = '' as $$
  select null::uuid, 'Untitled Story'::text;
$$;
revoke all on function public.list_my_story_deletions() from public, anon;
grant execute on function public.list_my_story_deletions() to authenticated;
`;

const listDeletions0017Replace = `
create or replace function public.list_my_story_deletions()
returns table (story_id pg_catalog.uuid, title pg_catalog.text)
language sql stable security definer set search_path = '' as $$
  select null::pg_catalog.uuid, 'Untitled Story'::pg_catalog.text;
$$;
`;

const listDeletions0017Fixed = `
${listDeletions0017Replace}
revoke all on function public.list_my_story_deletions() from public, anon, service_role;
grant execute on function public.list_my_story_deletions() to authenticated;
`;

const listDeletionsDropRecreateLeak = `
drop function public.list_my_story_deletions();
create function public.list_my_story_deletions()
returns table (story_id pg_catalog.uuid, title pg_catalog.text)
language sql stable security definer set search_path = '' as $$
  select null::pg_catalog.uuid, 'Untitled Story'::pg_catalog.text;
$$;
grant execute on function public.list_my_story_deletions() to authenticated;
`;

const listDeletionsPublicGrantLeak = `
${listDeletions0017Replace}
grant execute on function public.list_my_story_deletions() to public;
`;

{
  // CREATE OR REPLACE preserves 0016's revokes.
  const replacePreserves = auditMigrations([
    { name: '0016_creator_story_delete_restore.sql', sql: listDeletions0016 },
    { name: '0017_story_deletion_list_titles.sql', sql: listDeletions0017Replace },
  ]);
  assert.deepEqual(replacePreserves.violations, []);

  // Explicit 0017 grants/revokes also pass.
  const fixed0017 = auditMigrations([
    { name: '0016_creator_story_delete_restore.sql', sql: listDeletions0016 },
    { name: '0017_story_deletion_list_titles.sql', sql: listDeletions0017Fixed },
  ]);
  assert.deepEqual(fixed0017.violations, []);

  // DROP + CREATE resets ACLs in PostgreSQL, leaking PUBLIC/anon EXECUTE unless re-revoked.
  const dropLeak = auditMigrations([
    { name: '0016_creator_story_delete_restore.sql', sql: listDeletions0016 },
    { name: '0017_story_deletion_list_titles.sql', sql: listDeletionsDropRecreateLeak },
  ]);
  assert.deepEqual(
    dropLeak.violations.map((v) => v.rule),
    ['public-revoke-missing', 'anon-revoke-missing']
  );
  assert.match(
    dropLeak.violations[0].message,
    /REVOKE ALL ON FUNCTION public\.list_my_story_deletions\(\) FROM PUBLIC, anon;/
  );

  // Explicit GRANT TO PUBLIC is rejected.
  const publicLeak = auditMigrations([
    { name: '0016_creator_story_delete_restore.sql', sql: listDeletions0016 },
    { name: '0017_story_deletion_list_titles.sql', sql: listDeletionsPublicGrantLeak },
  ]);
  assert.deepEqual(
    publicLeak.violations.map((v) => v.rule),
    ['public-execute']
  );
  assert.match(
    publicLeak.violations[0].message,
    /REVOKE ALL ON FUNCTION public\.list_my_story_deletions\(\) FROM PUBLIC;/
  );
}

// 3. SET search_path checks (missing, dropped on CREATE OR REPLACE, unsafe values, ALTER FUNCTION).
{
  const missingSearchPath = auditMigrations([
    {
      name: '0099_missing_sp.sql',
      sql: `
        create function public.bad_sp(id uuid)
        returns void language plpgsql security definer as $$ begin end; $$;
        revoke all on function public.bad_sp(uuid) from public, anon;
        grant execute on function public.bad_sp(uuid) to authenticated;
      `,
    },
  ]);
  assert.deepEqual(
    missingSearchPath.violations.map((v) => v.rule),
    ['search-path']
  );
  assert.match(missingSearchPath.violations[0].message, /SET search_path = ''/);

  // CREATE OR REPLACE omitting SET search_path drops search_path while preserving ACLs.
  const replacedWithoutSp = auditMigrations([
    {
      name: '0098_good.sql',
      sql: `
        create function public.kept_acl() returns void
        language plpgsql security definer set search_path = '' as $$ begin end; $$;
        revoke all on function public.kept_acl() from public, anon;
      `,
    },
    {
      name: '0099_bad_replace.sql',
      sql: `
        create or replace function public.kept_acl() returns void
        language plpgsql security definer as $$ begin end; $$;
      `,
    },
  ]);
  assert.deepEqual(
    replacedWithoutSp.violations.map((v) => [v.rule, v.file]),
    [['search-path', '0099_bad_replace.sql']]
  );

  // Unsafe search_path values rejected; explicit schema list accepted.
  const unsafeSp = auditMigrations([
    {
      name: '0099_unsafe_sp.sql',
      sql: `
        create function public.from_curr() returns void
        language sql security definer set search_path from current as $$ select; $$;
        revoke all on function public.from_curr() from public, anon;

        create function public.pg_temp_first() returns void
        language sql security definer set search_path = pg_temp, pg_catalog as $$ select; $$;
        revoke all on function public.pg_temp_first() from public, anon;

        create function public.explicit_schemas() returns void
        language sql security definer set search_path = pg_catalog, public as $$ select; $$;
        revoke all on function public.explicit_schemas() from public, anon;
      `,
    },
  ]);
  assert.deepEqual(
    unsafeSp.violations.map((v) => [v.rule, v.sig]),
    [
      ['search-path', 'public.from_curr()'],
      ['search-path', 'public.pg_temp_first()'],
    ]
  );

  // ALTER FUNCTION SET search_path fixes missing search_path.
  const alterFixesSp = auditMigrations([
    {
      name: '0099_alter_sp.sql',
      sql: `
        create function public.fixed_later() returns void
        language sql security definer as $$ select; $$;
        alter function public.fixed_later() set search_path = '';
        revoke all on function public.fixed_later() from public, anon;
      `,
    },
  ]);
  assert.deepEqual(alterFixesSp.violations, []);
}

// 4. Role allowlist and intentional anon allowlist.
{
  const roleLeak = auditMigrations([
    {
      name: '0099_role_leak.sql',
      sql: `
        create function public.extra_role() returns void
        language sql security definer set search_path = '' as $$ select; $$;
        revoke all on function public.extra_role() from public, anon;
        grant execute on function public.extra_role() to custom_role;
      `,
    },
  ]);
  assert.deepEqual(
    roleLeak.violations.map((v) => v.rule),
    ['role-allowlist']
  );
  assert.match(roleLeak.violations[0].message, /REVOKE ALL ON FUNCTION public\.extra_role\(\) FROM custom_role;/);

  const allowlistedAnon = auditMigrations(
    [
      {
        name: '0099_anon_ok.sql',
        sql: `
          create function public.public_invite_preview(token_hash text) returns void
          language sql security definer set search_path = '' as $$ select; $$;
          revoke all on function public.public_invite_preview(text) from public;
          grant execute on function public.public_invite_preview(text) to anon;
        `,
      },
    ],
    {
      intentionalAnonGrants: new Map([
        ['public.public_invite_preview(text)', 'Test fixture for intentional anon RPC'],
      ]),
    }
  );
  assert.deepEqual(allowlistedAnon.violations, []);
}

// 5. Current repo migrations pass and CLI is cwd-independent.
{
  const live = auditMigrationsDir();
  assert.equal(live.violations.length, 0);
  assert.ok(live.definerFunctions.length >= 40, `Expected >=40 active definers, got ${live.definerFunctions.length}`);

  const cli = spawnSync(process.execPath, [CHECK_SCRIPT], {
    cwd: APP_DIR,
    encoding: 'utf8',
  });
  assert.equal(cli.status, 0, cli.stderr || cli.stdout);
  assert.match(cli.stdout, /SECURITY DEFINER privilege audit passed/);
}

console.log('Passed: SECURITY DEFINER privilege audit fixtures and CLI checks.');
