-- Read-only catalog inspection. Never select scheduler command text, Vault
-- values, application rows, URLs, headers, function bodies, or credentials.
-- query_to_xml permits optional pg_cron metadata without parsing an absent
-- cron.job relation; only aggregate counts leave that subquery.
WITH schedule AS (
  SELECT CASE WHEN to_regclass('cron.job') IS NOT NULL THEN
    query_to_xml($query$
      SELECT count(*) AS job_count,
        count(*) FILTER (WHERE active AND schedule = '*/15 * * * *') AS active_15,
        count(*) FILTER (WHERE command ILIKE '%x-story-cleanup-cron-secret%') AS header_count,
        count(*) FILTER (WHERE command ILIKE '%sweep%') AS sweep_count
      FROM cron.job
      WHERE command ILIKE '%/functions/v1/story-cleanup%'
    $query$, false, false, '')
  ELSE NULL END AS metadata
)
SELECT
  (SELECT coalesce(json_agg(version ORDER BY version), '[]'::json)
   FROM supabase_migrations.schema_migrations
   WHERE version ~ '^[0-9]+$') AS migration_versions,
  to_regclass('cron.job') IS NOT NULL AS cleanup_cron_available,
  CASE WHEN metadata IS NULL THEN NULL ELSE
    ((xpath('/table/row/job_count/text()', metadata))[1]::text)::integer END AS cleanup_job_count,
  CASE WHEN metadata IS NULL THEN NULL ELSE
    ((xpath('/table/row/active_15/text()', metadata))[1]::text)::integer END AS cleanup_active_15_minute_jobs,
  CASE WHEN metadata IS NULL THEN NULL ELSE
    ((xpath('/table/row/header_count/text()', metadata))[1]::text)::integer END AS cleanup_header_job_count,
  CASE WHEN metadata IS NULL THEN NULL ELSE
    ((xpath('/table/row/sweep_count/text()', metadata))[1]::text)::integer END AS cleanup_sweep_body_job_count,
  EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') AS pg_net_installed,
  to_regclass('public.profiles') IS NOT NULL AS profiles_table_available,
  to_regclass('public.children') IS NOT NULL AS children_table_available,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname IN (
    'request_story_deletion', 'restore_story_deletion', 'unlink_story_from_bookshelf',
    'restore_story_bookshelf_link', 'shared_story_media_paths', 'claim_story_deletions',
    'claim_story_deletion', 'abandon_exhausted_story_deletions',
    'mark_story_deletion_bytes_deleted', 'mark_story_deletion_failed',
    'set_story_deletion_mux_search_page', 'finish_story_deletion',
    'enqueue_expired_story_uploads', 'requeue_story_deletion', 'purge_story_deletions'
   )) AS cleanup_rpc_count,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'private' AND p.prokind = 'f') AS private_helper_count
FROM schedule;
