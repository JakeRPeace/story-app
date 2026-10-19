# Release and incident runbook

Status: draft; **release/rollback/rotation exercise outstanding**. Jake and Ali
own operations. Before production, name the primary and backup for releases,
hosting, monitoring, privacy support, and incidents, with privately stored
contact details and a verified escalation route.

## Release

1. Select an immutable source revision and record the intended environment.
   Run the [plan checks](../plan/README.md#verification-commands) using Node 22
   as in CI, plus relevant SQL and physical-device checks. Keep `dist/` intact.
2. Review the actual target migration history, function versions, config diff,
   and rollback compatibility. Use explicit project selection and a migration
   dry run. Never infer hosted state from the Git merge history.
3. Build an internal preview with EAS. Verify synthetic cold/warm links,
   authentication, publication/playback, authorization denials, retry, and cleanup.
4. Confirm every [readiness gate](production-readiness.md), including privacy
   and device evidence. Production's `FAMILY_STORY_HOSTED_GATE=closed` in
   committed `eas.json` stays closed until a reviewed change opens it. Dashboard
   values cannot open it; local native release paths are not blocked by that gate.
5. Prepare the concrete build/config/migration changes for final release review.
   Record approval and deployment evidence. A passing preview alone does not
   authorize store submission or opening real-data access.

## Monitoring and incident response

Monitoring configuration and alert delivery still need implementation. Define
alerts for auth failures, publication failures, playback failures, cleanup
abandonment/backlog, and stale/missing sweeps. Record IDs and short codes only;
exclude names, titles, notes, raw paths/URLs, tokens, and request bodies.

1. Assign an incident ID and primary responder; notify the backup owner using
   the agreed private escalation route. Establish affected project and revision.
2. For unauthorized disclosure or unsafe writes, preserve evidence and contain
   using a reviewed deployment/config change. The EAS build gate is not a
   runtime kill switch. Current code has no claimed global upload-disable switch;
   `MUX_UPLOAD_ENABLED=off` disables only Mux upload creation, not Storage uploads
   or deletion cleanup. Do not disable RLS or deletion workers as a shortcut.
3. Reproduce with synthetic accounts, establish scope, and inspect only necessary
   redacted telemetry. Preserve deletion state and drafts while fixing the cause.
4. Roll back app code only after checking manifest and database compatibility.
   Older builds cannot safely read the v3 recording manifest. Prefer a forward
   fix when schema/data changed; never destructively reverse migrations ad hoc.
5. For credential exposure, rotate only affected credentials in the owning
   provider, update server-side consumers privately, verify denial with old
   credentials and success with new ones, then revoke old access. Rehearse with
   synthetic credentials; never log values or ship server keys to clients.
6. Route affected-family communication and legal reporting through the approved
   privacy process. Restore service only after security, publish/playback, and
   deletion checks pass. Record cause, scope, measured recovery, and follow-ups.

## Required rehearsal

In an isolated synthetic environment, deploy a preview, induce a publish failure,
rehearse safe rollback/forward fix and credential rotation, confirm alert routing,
and prove cleanup continues. Record evidence and unresolved gaps in readiness.
