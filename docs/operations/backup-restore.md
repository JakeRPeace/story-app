# Backup and restore runbook

Status: draft procedure; **no restore rehearsal completed**. Owners: Jake and
Ali; primary operator, backup operator, and escalation contact remain to be
assigned. Use synthetic data until the procedure and vendor evidence pass.

## Prerequisites

- Confirm actual Supabase plan backup/restore availability, encryption, region,
  access controls, retention, and restore granularity. P-06's preference for
  built-in backups does not establish Free-plan support.
- Confirm written provider windows against A-05/A-08. Database backup does not
  establish recovery of Storage objects or Mux assets. Inventory each separately.
- Define and test a durable, access-restricted deletion ledger covering the
  longest restorable backup window. Include global deletion, per-Bookshelf
  unlinking, erasure holds, and completed purges. The expiring `story_deletions`
  queue alone cannot prove coverage of deletion events after a backup snapshot.
- Choose an isolated restore target with public serving, uploads, notifications,
  and scheduled cleanup disabled. Do not restore over the source project.

## Rehearsal

1. Create synthetic Stories on two Bookshelves and capture a backup using the
   confirmed plan mechanism. Record IDs and snapshot time only.
2. After the snapshot, unlink one Story from one Bookshelf, globally delete a
   second Story, and complete a synthetic purge. Preserve these later events
   in the proposed independent deletion ledger.
3. Restore into the isolated target. Before enabling any client access, replay
   all post-snapshot deletion/unlink/erasure events. Never recreate purged
   provider objects or reactivate expired invitations/sessions from old data.
4. Run RLS suites and synthetic Parent/Reader/non-member probes. Deleted Stories
   must be unavailable; the unlinked Story stays available only on its remaining
   Bookshelf. Verify no preview URL can serve restored deleted media.
5. Check restored reservation, cleanup-queue, lease, and scheduler state before
   allowing any worker to run. Reconcile missing media without claiming success
   or deleting unrelated objects.
6. Record restore duration, data loss interval, deletion replay coverage, and
   failures. Jake and Ali approve recovery objectives only after measurement.
7. Dispose of the isolated synthetic environment through the provider's normal
   authorized cleanup flow; record the outcome without secret values.

## Recovery decision

If backup capability, ledger completeness, or deletion replay is unproven,
keep serving and uploads closed and escalate to both owners. A successful
database restore alone never authorizes reopening. Production cutover requires
review of the concrete restore and evidence; do not change DNS or credentials
as part of a rehearsal.
