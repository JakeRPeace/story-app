#!/usr/bin/env bash
# Offline regression checks: synthetic mock credentials only; no API/DB access.
set -euo pipefail
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source "$script_dir/test-supabase-rls-common.sh"
export RLS_REPO_ROOT="$script_dir/.."
python3 - <<'PY'
import json, os, pathlib, subprocess, tempfile
root = pathlib.Path(os.environ['RLS_REPO_ROOT']).resolve()
common = root / 'scripts/test-supabase-rls-common.sh'
def shell(body):
    return subprocess.run(['bash', '-euc', 'source "$1"; ' + body, 'checks', str(common)],
                          text=True, capture_output=True, check=True).stdout
expected = sorted(p.name for p in (root / 'supabase/tests').glob('*.sql') if p.name != 'storage-rls.sql')
for runner in ['test-supabase-rls.sh', 'test-supabase-rls-docker.sh', 'test-supabase-rls-hosted.sh']:
    actual = subprocess.check_output(['bash', str(root/'scripts'/runner), '--list-suites'], text=True)
    assert sorted(pathlib.Path(p).name for p in actual.splitlines()) == expected
expanded = shell('inline_psql_includes "$tests_dir/rls.sql"')
assert '\\ir ' not in expanded and '\\set ' not in expanded
assert '21' in expanded and 'storage.objects' in expanded
seeded = shell('inline_seed_after_begin "$(inline_psql_includes "$tests_dir/rls.sql")"')
seed = (root / 'supabase/seed.sql').read_text().strip()
assert seeded.count(seed) == 1
assert seeded.index(seed) > seeded.index('BEGIN;')
assert seeded.index(seed) < seeded.rindex('ROLLBACK;')
assert 'BEGIN;' not in shell('inline_psql_includes "$tests_dir/migration-0010-idempotent.sql"')
with tempfile.TemporaryDirectory(prefix='rls-helper-check-') as folder:
    directory = pathlib.Path(folder)
    # New migration checks are discovered without editing any runner.
    (directory/'migration-9999-synthetic.sql').write_text('SELECT true;\n')
    unsupported = directory/'unsupported.sql'
    unsupported.write_text('\\connect unexpected\n')
    rejected = subprocess.run(['bash', '-euc', 'source "$1"; inline_psql_includes "$2"',
                               'checks', str(common), str(unsupported)], capture_output=True)
    assert rejected.returncode != 0
    rejected = subprocess.run(['bash', '-euc', 'source "$1"; inline_seed_after_begin "BEGIN;"',
                               'checks', str(common)], capture_output=True)
    assert rejected.returncode != 0
    future = shell('tests_dir="'+folder+'"; list_sql_suites')
    assert 'migration-9999-synthetic.sql' in future
    mock = directory/'curl'
    mock.write_text('''#!/usr/bin/env python3
import json, os, sys
sys.stdin.read()  # Discard synthetic Authorization header; never log it.
args = sys.argv
payload = json.loads(args[args.index('--data-binary')+1])
query = payload['query']
with open(os.environ['RLS_MOCK_LOG'], 'a') as log:
    log.write(json.dumps({'read_only': payload['read_only'], 'suite': 'SELECT true AS suite_checks_passed' in query})+'\\n')
if 'SELECT true AS suite_checks_passed' in query:
    print('[{"suite_checks_passed":true}]')
elif os.environ.get('RLS_MOCK_VALID') == 'true':
    if 'count(*) OVER ()' in query:
        rows = [{'table_name':'stories', 'relrowsecurity':True, 'relforcerowsecurity':True, 'public_table_count':1}]
    elif 'r.rolbypassrls' in query:
        names = ['is_current_user_bookshelf_member','can_current_user_access_story',
                 'is_current_user_bookshelf_reader','can_read_story_media','can_write_story_media',
                 'can_publish_story_upload','lock_story_upload_reservation','cleanup_expired_story_uploads',
                 'enqueue_expired_story_uploads','finish_story_deletion','can_current_user_record_to_bookshelf',
                 'can_current_user_read_reader_profile','audit_story_deletion_queue']
        rows = [{'schema_name':'private','function_name':name,'prosecdef':True,
                 'empty_search_path':True,'owner_bypasses_rls':True} for name in names]
    elif 'WITH required_tables' in query:
        keys = ['no_anon_role_table_grants','no_anon_table_privileges','client_tables_have_policies',
                'authenticated_can_update_only_story_title','authenticated_cannot_insert_stories',
                'stories_note_column_absent','authenticated_cannot_insert_story_links','all_required_tables_exist']
        rows = [{key:True for key in keys}]
    elif 'FROM storage.buckets' in query:
        rows = [{'id':'story-media','public':os.environ.get('RLS_MOCK_PUBLIC') == 'true',
                 'file_size_limit':52428800,'allowed_mime_types':['video/mp4']}]
    else:
        rows = [{'migration_versions':['0010','0011'],'cleanup_cron_available':False,
                 'cleanup_job_count':None,'cleanup_active_15_minute_jobs':None,
                 'cleanup_header_job_count':None,'cleanup_sweep_body_job_count':None,
                 'pg_net_installed':False,'cleanup_rpc_count':15,'private_helper_count':13}]
    print(json.dumps({'rows':rows}))
else:
    # Deliberately fail metadata, with a canary that must never reach stdout.
    print('{"error":"RAW_RESPONSE_CANARY"}')
''')
    mock.chmod(0o700)
    log = directory/'calls.jsonl'
    env = {**os.environ, 'PATH': folder+':'+os.environ['PATH'],
           'SUPABASE_PROJECT_REF': 'syntheticproject', 'SUPABASE_ACCESS_TOKEN': 'SYNTHETIC_TOKEN_CANARY',
           'RLS_MOCK_LOG': str(log)}
    runner = ['bash', str(root/'scripts/test-supabase-rls-hosted.sh')]
    for flags in [[], ['--read-only']]:
        log.write_text('')
        result = subprocess.run(runner+flags, env=env, text=True, capture_output=True)
        calls = [json.loads(line) for line in log.read_text().splitlines()]
        assert result.returncode != 0  # Unknown metadata fails closed.
        assert len(calls) == 5 and all(c['read_only'] and not c['suite'] for c in calls)
        assert 'behavior_suites=NOT_RUN' in result.stdout
        assert 'CANARY' not in result.stdout+result.stderr
    good = subprocess.run(runner, env={**env, 'RLS_MOCK_VALID':'true'}, text=True, capture_output=True)
    assert good.returncode == 0, good.stdout+good.stderr
    assert 'behavior_suites=NOT_RUN' in good.stdout
    public = subprocess.run(runner, env={**env, 'RLS_MOCK_VALID':'true', 'RLS_MOCK_PUBLIC':'true'}, text=True, capture_output=True)
    assert public.returncode != 0 and 'rls-storage-bucket story-media failed' in public.stdout
    log.write_text('')
    result = subprocess.run(runner+['--run-synthetic-suites'], env=env, text=True, capture_output=True)
    calls = [json.loads(line) for line in log.read_text().splitlines()]
    assert sum(c['suite'] and not c['read_only'] for c in calls) == len(expected)
    assert all(name+': PASS' in result.stdout for name in expected)
    assert 'CANARY' not in result.stdout+result.stderr
print('PASS: runner suite discovery, future migration discovery, Storage include, transactional seed, read-only default, explicit suite opt-in, fail-closed metadata, response/token redaction')
PY
