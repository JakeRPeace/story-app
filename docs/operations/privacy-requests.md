# Privacy request runbook

Status: draft; **counsel/Freya review and synthetic exercise outstanding**.
Jake and Ali own the family privacy inbox (P-06); the actual monitored inbox,
primary responder, backup, and escalation contact must be recorded privately
before launch. Do not invent legal deadlines or consent methods.

## Intake and scope

1. Record a request ID, received time, request class, and assigned responder in
   an access-controlled system. Do not copy family content into repo issues,
   logs, analytics, or agent checkpoints.
2. Verify identity and authority using the counsel-approved process. Until that
   process exists, escalate; do not request extra identity documents ad hoc.
3. Distinguish ordinary account deletion, an owning Reader's Story deletion,
   Parent Bookshelf removal, and formal erasure. Confirm affected IDs and scope
   before any action; preserve unrelated families' access.

## Authorized behavior

- Owning-Reader Story deletion hides it everywhere immediately, permits
  supported restore for 30 days, then begins server purge at day 30.
- Parent removal unlinks only their Bookshelf. Last-link removal starts the same
  retention timeline. Ordinary Reader account deletion preserves attribution;
  formal erasure of the Reader's Stories is a separate A-05 path.
- A Parent's formal erasure scope is their own Bookshelf, except a request
  involving their own child appearing in the Story. The everywhere-erasure
  exception and non-restorable handling remain pending counsel confirmation;
  do not treat the ordinary Reader-restorable delete RPC as an erasure system.
- Consent withdrawal and child-data requests require the approved counsel
  process. No operator UI or automated formal-erasure workflow is claimed here.

## Execution and verification

1. Have the assigned operator review scope and approved action with the backup
   owner. Use existing authorized product/server operations where their semantics
   match; escalate unsupported requests for an explicitly reviewed implementation.
2. Verify immediate access denial with synthetic equivalents, including direct
   Story access, alternate Bookshelves, and signed media behavior. Existing signed
   URL expiry/vendor cache behavior requires evidence; do not promise instant
   revocation without it.
3. Track database, Storage-prefix, Mux upload/asset/rendition, backup, and restore
   ledger handling through completion. Queueing a tombstone is not proof of purge.
4. Escalate failed/abandoned cleanup, missing vendor evidence, or incomplete scope
   to both owners. Keep affected access blocked; do not mark the request fulfilled.
5. Respond using approved wording and measured/vendor-confirmed timelines.
   Record IDs/status/time only and the evidence location in the private case.

## Required exercise

Use invented accounts on two Bookshelves to rehearse Reader deletion, Parent
unlink, last-link restore, denied cross-family actions, and a failed provider
cleanup. Review the formal-erasure/consent scenario with counsel before use.
Attach the result to [production readiness](production-readiness.md).
