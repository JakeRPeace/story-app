# Production readiness

Status: **not ready for real family data**. This is an execution checklist,
not a certification. Jake and Ali own operations (P-06); assign a primary and
backup for each duty before production. No production credentials, migration,
deployment, or schedule was changed by the 2026-10-17 local baseline.

## Evidence register

For each check, record date, source commit, environment/project, operator,
result, and an evidence location. Evidence uses synthetic IDs and status codes;
exclude names, notes, titles, media URLs, authentication links, and secret values.

| Gate | Evidence required | Current evidence |
|---|---|---|
| Local app | Locked install, typecheck, strict lint, export, sweep, dev-login stripping, browser smoke | [Local baseline](../testing/local-baseline-2026-10-17.md); passed with runtime caveat. |
| Database security | All current migrations and SQL suites, including Storage, deletion, picker, and owner-only title tests | Local Docker run on draft PR #71 branch (2026-10-22): migrations 0001–0014 applied in order and all SQL suites passed. Not hosted proof. |
| Hosted schema | Actual history/schema reconciled through all migrations in `supabase/migrations/` (`0001`–`0026`); reviewed dry run | **Verified 2026-12-21** (`rpnvfmdaceodbcvysdra`, production): `0018`–`0025` applied and `0015`–`0017`/`0026` history timestamps reconciled; `supabase migration list --remote` matches `0001`–`0026` and `db push --remote --dry-run` reports `upToDate: true`. All 18 public tables have RLS enabled and forced, 0 `anon`/`PUBLIC` grants, 0 `SECURITY DEFINER` functions missing empty `search_path`, and private `story-media` / `child-photos` buckets confirmed. |
| Reader invitations | Hosted Auth requires email confirmation; exact hosted web and native callback URLs; recipient allowlist, allowed project ref, stable token-encryption and recipient-HMAC keys, and scheduled closed-invitation purge configured | **Share links ready; email invites gated (2026-12-24):** `reader-invitations` v15 and `reader-invitation-preview` v6 updated and redeployed with comma-separated origin support, decoupled `story.peaces.lol` redirect validation, Resend-free share-link creation (`create_link`), and validity-only preview for both link and email tokens; `READER_INVITATION_RECIPIENT_HMAC_KEY`, `READER_INVITATION_TOKEN_ENCRYPTION_KEY`, `READER_INVITATION_REDIRECT_URL`, `READER_INVITATION_ALLOWED_ORIGIN`, and `READER_INVITATION_ALLOWED_PROJECT_REFS` set, and `purge-closed-reader-invitations` scheduled daily (`17 3 * * *`). Email sending (`READER_INVITATION_RESEND_API_KEY`, `READER_INVITATION_EMAIL_FROM`, `READER_INVITATION_RECIPIENT_ALLOWLIST`), Cloudflare `web/links` redeploy (`READER_INVITATION_PREVIEW_URL`), and Auth email-confirmation/redirect settings still unverified/unset. |
| Hosted media | Authorized cross-session sample publication/playback; denied other-family access; safe retry | **Configured 2026-12-21, not yet device-tested:** `mux-upload` v24, `mux-upload-status` v8, `mux-webhook` v8, `mux-playback-token` v8 deployed; all 8 Mux secrets set (`MUX_UPLOAD_ENABLED=on`, `MUX_TEST_MODE=off`, token, signing key/private key, webhook secret, allowed origin). End-to-end recording/webhook/playback verification pending on iPhone. |
| Cleanup | Deployed handler, configured secret names, 15-minute sweep, retry/abandonment alert, due-time purge | **Partially verified 2026-12-21:** `story-cleanup` v15 deployed, `STORY_CLEANUP_CRON_SECRET` set, `story-cleanup-sweep` active (`*/15 * * * *`, recent runs `succeeded`), `purge-closed-reader-invitations` (`17 3 * * *`) and `purge-client-failure-events` (`37 3 * * *`) scheduled. Retry/abandonment alerting and due-time purge drill still pending. |
| Native auth/links | Physical-device session persistence, sign-out, cold/warm callbacks; correct platform associations | Not verified; Apple Team ID/AASA remains deferred. |
| Native media | Recovery checklist, measured recording limits, checksum work, physical-iPhone backup exclusion | Not complete. |
| Browser/accessibility | Chrome/Safari/Firefox, keyboard, text scaling, screen readers | Chrome baseline smoke only; full matrix outstanding. |
| Backup/restore | Plan capability and vendor windows confirmed; tombstone replay before serving restored data | Not verified; see [restore runbook](backup-restore.md). |
| Privacy | Freya/counsel/A-08, processor terms, US region, written deletion/backup windows, request rehearsal | Not complete; see [privacy runbook](privacy-requests.md). |
| Release/incident | Named owners, support inbox, alert routing, rollback and rotation rehearsal, and GitHub branch ruleset on `refs/heads/entire/**` (restrict creations/updates; clear deletion restriction or allow admin bypass for cleanup; note custom `refs/entire/*` has no ruleset block and relies on `push_sessions: false`, local `pre-push`, and scheduled `Entire guard`) | Not complete; see [release runbook](release-and-incident.md). |

Real recipients remain blocked until all five gates are met: (1) configure the
server-side recipient allowlist; (2) deploy and verify the rate limits in
migration `0015_reader_invitation_limits.sql`; (3) complete A-08 processor
sign-off — the Resend entry is with Garnet, and Google Gemini is a logged
exception (Jake, 2026-12-06) because paid Gemini terms allow transient storage
in any country, which conflicts with the US-only default; (4) schedule
`purge_closed_reader_invitations`; and (5) counsel sign-off.
Personal Story Prompt Spark stays off until `GEMINI_PAID_TIER` is exactly
`true`, migrations `0024_story_prompt_quota.sql` and `0025_story_prompt_quota_inactive.sql` are applied, and the Gemini key
remains server-side.

## Synthetic hosted verification sequence

1. Confirm the intended project and US region through authorized tooling.
   Read actual migration history and compare schema before repairing history.
   Do not assume a dated handoff's expected migration list still applies.
2. Compare history against every migration in `supabase/migrations/` (currently
   through `0026_client_failure_events.sql`). In particular, check 0008 deletion,
   0009 multi-Bookshelf publication, 0010 direct-insert lockdown/note-column
   removal, 0011 Parent recording, 0012 Parent setup, 0013 Mux finalization,
   0014–0015 Reader invitations/limits, 0016–0017 creator delete/restore, and
   0018–0020 selection metadata and multi-segment Mux Stories, and
   `0024_story_prompt_quota.sql` and `0025_story_prompt_quota_inactive.sql` for the Gemini prompt limit. Review
   `db push --dry-run`; apply only the reviewed missing migrations. Never reset
   a hosted database.
3. Run the local SQL suites, then the explicit-project hosted helper. Confirm
   it exercises Storage, deletion, multi-Bookshelf publication, picker, and
   owner-only title checks. Synthetic fixtures must roll back.
4. Follow [Supabase deployment instructions](../../supabase/README.md) for
   function configuration and scheduling. Keep production closed and Mux
   disabled until the synthetic hosted checks and privacy gates are met.
   Confirm the cleanup handler rejects missing/incorrect cron credentials.
   For Reader invitations, require hosted Auth email confirmation because
   acceptance trusts `email_confirmed_at` to match the invited address. Hosted
   Auth `Redirect URLs` already contains `https://story.peaces.lol/auth/callback`;
   add `com.alipeace.familystory://auth/callback` only when native sign-in is
   tested against hosted.
   Configure `READER_INVITATION_RECIPIENT_ALLOWLIST` as `*@resend.dev` plus
   named team test inboxes (configured privately), set
   `READER_INVITATION_ALLOWED_PROJECT_REFS` to the hosted project ref, and
   provision stable `READER_INVITATION_TOKEN_ENCRYPTION_KEY` and
   `READER_INVITATION_RECIPIENT_HMAC_KEY` secrets. Generate the HMAC key with
   `openssl rand -hex 32`; keep it secret and stable because rotation resets
   recipient rate-limit history. After A-08 confirms the retention period and
   migration 0015 is applied, schedule `purge_closed_reader_invitations` with
   `pg_cron` using the example in migration 0015 and verify the job is present
   exactly once. Complete this before real recipients. Its 48-hour ledger
   retention covers the 24-hour rate-limit window.
5. Provision synthetic sessions using authorized test tooling. Hosted preview
   uploads accept **Use sample clip** only; camera recordings stay local.
   Publish to two active Reader Bookshelves; retry without duplicate media or
   links. Verify the appropriate Parents can play and an unrelated account cannot.
6. Interrupt a sample upload and retry. The local draft must survive failure;
   finalization must precede draft disposal. Sign-out must clear remote views.
7. Verify Reader delete, Parent unlink/restore, last-link deletion, reservation
   expiry, and due-time cleanup with synthetic fixtures. Use local SQL tests
   for time manipulation; never advance or mass-edit production timestamps.
8. Record evidence and unresolved failures. Keep production's committed hosted
   gate closed until the full register is satisfied and reviewed.

The current Story cleanup tombstone queue is not by itself a disaster-recovery
deletion ledger: completed rows are eventually purged. The restore design must
cover deletion events newer than the backup even after queue rows expire.
