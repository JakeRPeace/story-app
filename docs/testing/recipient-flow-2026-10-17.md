# Recipient flow verification — 2026-10-17

Synthetic fixtures only. Branch `codex/readiness-followups` at `44ccf88`, included in [draft PR #61](https://github.com/ali-peace/story-app/pull/61). No hosted writes, deployments, dependency changes, or production-gate changes.

The recipient picker now appears at review for one or many eligible Bookshelves. General entry records immediately, initializes an explicit empty selection when several shelves are eligible, and preselects a sole eligible shelf. Shelf entry preselects that shelf. Picks can be cleared; publishing stays disabled until at least one eligible shelf is picked. A reserved upload shelf remains locked. Explicit empty picks, selected picks, and legacy drafts remain distinct through persistence. Stale saved picks are removed at review/recovery rather than replaced with an arbitrary recipient.

Parents can record to their own shelves alongside shelves where they are active Readers. Local authorization uses fixture ownership/active relationships, not a caller's global role. Cloud summaries explicitly exclude a non-owning Parent membership from recording; migration 0011 checks actual database ownership or active Reader membership for reservation, media access, and both publication RPCs. It retains 0010 direct Story/link INSERT lockdown, immutable published media, reservation locks, and idempotent one-Story publication. The creator can edit their own title/note regardless of contextual Parent/Reader role; another Parent cannot edit someone else's Story. The title RLS policy now requires creator identity plus a currently recordable active link.

Recovered recordings route through review instead of publishing directly. Their original Reader identity remains required. Other identified Readers' recovered drafts are filtered out. General entry can resume the newest owned ordinary draft even if its original storage shelf is no longer eligible. The recipient-flow changes do not themselves alter pending-take storage, manifest migration, checksums, backup, or iCloud behavior; the accompanying integrity work is documented in the [recording reliability report](recording-reliability-2026-10-17.md).

## Passed checks

Run from `apps/app`; `pnpm` was unavailable, so installed package entry points were invoked directly:

```sh
node node_modules/typescript/bin/tsc --noEmit
node node_modules/expo/bin/cli lint --max-warnings 0
node scripts/test-recipient-flow.mjs
node scripts/test-bookshelf-picker.mjs
node scripts/test-bookshelf-picker-web.mjs
node scripts/test-bookshelf-picker-persistence.mjs
node scripts/test-local-multishelf.mjs
node scripts/test-reader-filter.mjs
node scripts/test-signed-out-story-viewer.mjs
node scripts/test-story-title-owner.mjs
node scripts/test-camera-recorder.mjs
node scripts/test-take-lifecycle.mjs
node scripts/test-hosted-stories.mjs
node scripts/test-mux-upload.mjs
node scripts/test-supabase-story-mappers.mjs
NODE_OPTIONS=--no-experimental-global-navigator node scripts/test-story-notes.mjs
NODE_OPTIONS=--no-experimental-global-navigator node scripts/test-local-manifest.mjs
node scripts/test-storage-crash.mjs
```

Camera tests exercise general entry without a starting chooser, initial selections, visible single-shelf review, clearing all picks/disabling publish, persistence, and publishing without the original shelf. Parent tests exercise local one-Story/multi-shelf publication and retry, mixed membership, old drafts, unrelated/pending/removed denials, and spoofed Parent-role Reader filtering. The lifecycle matrix passed 63 cases. The storage-crash suite also passed 21,480 simulated kills across native and web. `git diff --check` passed.

The Node 26 global `navigator.locks` behavior makes the note suite stall without the supplied option; the coordinator independently identified this as baseline behavior. Node 22 is the repository target.

Expo 57 documentation was fetched before API-touching changes: [SDK 57](https://docs.expo.dev/versions/v57.0.0/), [Router](https://docs.expo.dev/versions/v57.0.0/sdk/router/), and [Camera](https://docs.expo.dev/versions/v57.0.0/sdk/camera/).

## Remaining evidence and integration

- `supabase/tests/recipient-parent-recording.sql` is a new transactional fixture covering Parent-only and mixed-role publication, both RPCs, atomic rejection of forbidden destinations, retries, frozen media, title ownership, pending/removed recordability, and direct INSERT lockdown. It has **not been executed**: Docker socket access was denied and no established disposable SQL stack was available. Migration 0011 has not been applied to hosted state.
- The hosted worker's separate `story-parent-recording.sql` initially expected an owner-only Parent to be denied their own title edit. That expectation must be aligned with final 0011's creator-owned edit behavior before the integrated SQL suite runs. Details are in `/tmp/story-agents/recipient-integration.md`.
- The broader local-manifest suite passed at an earlier integration point after checksum and recipient fixture updates. After subsequent async-verification and recovery changes, the latest direct rerun stops at the pending-write failure flag assertion (`test-local-manifest.mjs:2345`) after retry/discard. The complete `test:sweep` aggregate has not passed on final source. The hosted Parent title expectation was corrected to allow a recording Parent to edit their own Story, with a separate denial case for another creator's Story.
- Physical native recording, relaunch, and cloud publication remain unverified here. Hosted publication remains samples-only and existing production/privacy/device gates stay closed. This work does not add notifications or broaden hosted preview media support.
- The package test scripts now include the recipient-flow and integrity suites. The current final-source manifest failure remains the pending-write retry/discard assertion described above.
