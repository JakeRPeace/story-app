# Recording storage integrity and iOS backup-exclusion source validation

Date: 2026-10-17. Branch: `codex/readiness-followups`. All media/identities in
these checks are synthetic. This report contains no physical-device validation.
No native app projects were generated, and no builds were deployed.

## Implemented storage boundary

- SHA-256 uses an incremental FIPS 180-4 implementation and SDK 57
  `File.open(FileMode.ReadOnly)` / `FileHandle.readBytes`. Each request is at most
  65,536 bytes, with a 64-byte hash block and 256-byte schedule. No native media
  `text`, `bytes`, `arrayBuffer`, or whole-recording allocation is used to hash.
  Handles close on success and failure. Short reads are supported; unexpected
  EOF, growth, empty files and IO failures fail verification.
- Each newly imported segment gets a `.mp4.sha256` checksum through the existing
  verified-stage/rename path **before** `.mp4.tmp` is promoted. The promoted bytes
  are rehashed before import returns. Pending markers remain the repository's
  responsibility and are retained if checksumming or promotion fails.
- SHA-256 runs in asynchronous 64 KiB reads and yields to the JS event loop after
  each chunk. Manifest hydration verifies every referenced clip; imports and
  orphan recovery use the same asynchronous verifier. A representative 4 MiB
  synthetic test confirms a timer advances during hashing and reads stay bounded.
- `localStore.resolveClipUri` is now a synchronous, cheap fail-closed lookup. It
  requires a verified URI/size/modification-time fingerprint, a present matching
  committed checksum sidecar, no conflicting staged sidecar, and no incident
  marker. The store rehashes on async hydration/import and reuses sealed digests
  for metadata-only writes. Same-size changes with a changed modification time,
  missing sidecars, or staged-digest mismatch are rejected. **Limit:** a hostile
  change that preserves URI, size and modification time can evade this fast path
  until the next asynchronous full verification; app-owned media is treated as
  immutable between those verification boundaries.
- Native manifest writes add optional `mediaChecksums: { [relativePath]: sha256 }`
  to understood records, including previous takes. Completed checksum stages also remain authoritative
  across interrupted promotions; they cannot be replaced with a new digest for
  changed pending bytes. Existing version 1/2/3
  manifests remain readable; schema version 3 gains an optional field. Migration
  does not rewrite the live manifest during load. Existing files receive staged
  baseline sidecars on load; the next ordinary write embeds their digests.
  Unknown records are retained without adding fields. Enrollment write failure
  keeps readable records visible and marks storage as needing a check.
- **Legacy limit:** a first-read baseline cannot establish whether an old file
  was already corrupt. No checksum or playable-codec guarantee is claimed for
  corruption predating enrollment. Losing both manifest digest and checksum
  sidecar similarly removes historical integrity evidence.
- Recovery backups preserve checksum metadata while still stripping Story titles
  and notes. Restore registers historical digests before resolving media; a
  missing sidecar cannot silently override a digest from a backup.
- Mismatch returns no URI, preserves media, writes an integrity incident marker,
  and disables sweeping. Partial recovery protects affected paths before dropping
  those paths from the reviewable segment list and sets `recoveryIncomplete`.
  A failed single file is retained with that warning. Existing protection lists,
  attribution, pending-take recovery, `.tmp` promotion, previous takes, unknown
  files, tombstones, and tombstone-first deletion remain in place. Healthy
  segments remain resolvable. Failed files are intentionally kept for Repair;
  this worker does not implement destructive zero-playable-segment UI behavior.

## iOS source/configuration

`modules/story-media-backup` is an Apple-only local Expo module, discovered through
SDK 57's default `modules/` autolinking. There is no dependency, entitlement,
AppDelegate patch, broad backup switch, or generated `apps/app/ios` project.
Android's existing `allowBackup: false` remains unchanged.

The native module applies `URLResourceValues.isExcludedFromBackup = true` to
regular, non-symlink files matching `Documents/stories/*.mp4` or `*.mp4.tmp`.
It leaves Documents, the stories directory itself, manifests, recovery backups,
checksum metadata and unrelated app data alone. It handles the current flat
Story layout only; a future path/layout migration must update and retest this
scope. Symlink escape is rejected, while the standard iOS Documents path alias
is resolved before checking its child directory.

The store applies exclusion to the trusted `Caches/Camera` source before moving
it into Documents, then applies and reads back exclusion after staging and final
promotion, including resumed imports. Native source marking accepts only a
regular non-symlink `.mp4`/`.mov` directly beneath the app's Camera cache.
Failures do not
block recording/review or claim exclusion. `localStore.backupExclusionStatus()`
returns `supported`, `applied`, `verified`, and per-file read-back results. An
empty directory or missing module does not count as verified evidence. Do not
send these local filenames to telemetry. Expo Go cannot validate this module.

## Commands and results

Commands run from `apps/app`. `pnpm` is absent from this Linux worker's PATH, so
installed local binaries were used; no packages were installed or lockfile changed.

| Command | Result |
| --- | --- |
| `./node_modules/.bin/tsc --noEmit` | Passed. |
| `./node_modules/.bin/expo lint --max-warnings 0` | Passed. |
| `node scripts/test-media-integrity.mjs` | Passed after async verification changes: Node crypto oracle, bounded reads, timer responsiveness, staged mismatch, same-session sidecar loss, legacy migration, malformed metadata, corruption and partial recovery, backups and pending import. |
| `STORY_TEST_LARGE_HASH=1 node scripts/test-media-integrity.mjs` | Passed: 65,537 repeated 64 KiB synthetic chunks (4 GiB + 64 KiB), constant-size input buffer, SHA-256 matched Node crypto. This is a Linux algorithm test, not phone memory/latency evidence. |
| `node scripts/test-story-backup-exclusion.mjs` | Passed: actual Apple/Android autolinking resolution, module configuration, mocked read-back seam, missing module/OS errors/empty store/mixed flags, source scope guardrails. Does not compile or execute Swift. |
| `ruby -c modules/story-media-backup/ios/StoryMediaBackup.podspec` | Passed syntax check. |
| `STORY_STORAGE_ONLY=1 node scripts/test-local-manifest.mjs` | Passed native/web storage and recovery integration. Explicitly excludes that script's UI block. |
| `node scripts/test-local-manifest.mjs` | Passed full native/web manifest, storage, recovery and UI integration script. |
| `node scripts/test-story-notes.mjs` | Passed native + web. Synthetic browser host masks Node 26's process-level `navigator.locks` and restores its descriptor, exercising the browser CAS fallback. |
| `node scripts/test-take-lifecycle.mjs` | Passed 63 cases. |
| `node scripts/test-sweep-policy.mjs` | Passed. |
| `node scripts/test-storage-crash.mjs` | Passed 21,480 injected kills on the initial complete run, native + web, including startup, retries, backup/manifest staging, prior takes, partial recovery, tombstone-first deletion and unrelated Stories. Final-source rerun is recorded below. |

The full manifest integration script passes after the recipient worker updated
its Record UI fixture for the current recipient flow. The focused storage-only
command remains explicit. This report does not claim a complete `test:sweep`,
web export, native compilation, simulator, or physical-device run.

Follow-up integration run on the async-verification edits: the focused
integrity suite, backup-exclusion/autolinking suite, TypeScript check, and strict
lint, web export, and dev-login stripping pass. The SQL runner helper tests also
pass. The first aggregate `npm run test:sweep` stopped at
`test-local-manifest.mjs:687` in its corrupt-backup restore fixture. After
updating recovery to hash and seal backups before synchronous resolution, a
direct rerun advances farther after pending-promotion handling, but now fails at
`test-local-manifest.mjs:2345`: the pending-write failure flag remains set after
retry/discard. The aggregate sweep has not been rerun after these adjustments.
Do not treat the complete local sweep as passed until the remaining recovery
assertion is reconciled.

New tests are wired into `test:sweep`. `test:recording-reliability` runs the focused
storage/recovery suite together with integrity, exclusion configuration, notes,
lifecycle and crash checks.

## Remaining physical-device gate and evidence template

**Real-family iOS media remains gated.** Linux cannot compile or run this iOS
module or read Apple's resource flags. No iPhone model, OS, build or successful
backup-exclusion result is available from this worker. Flag read-back, restore,
codec playback and interrupted camera recovery need device evidence. OS power
loss/fsync behavior is not established by JS read-back and process-kill simulation.

On macOS with the supported Xcode/SDK, use a development build containing the
local module (`pnpm exec expo run:ios --device`, or the team's approved development
build workflow). Building native code is required; opening the project in Expo
Go is insufficient. Use only synthetic scenes and identifiers.

1. Install the pre-change development build, create multiple saved synthetic
   takes plus a pending/recovered take, and record their relative paths/digests.
   Upgrade without uninstalling to the new development build. Also test an
   older manifest/backup fixture; preserve the original Reader ID.
2. Open the store, invoke `localStore.backupExclusionStatus()` from a temporary
   development-only debug harness or debugger, and retain its raw result locally.
   Require `supported: true`, `applied: true`, and every expected media file
   present with `excluded: true`. Independently inspect each expected media URL
   with `resourceValues(forKeys: [.isExcludedFromBackupKey])`; do not accept an
   empty list or only the aggregate boolean.
3. Record a new synthetic take. Check both staging (`.mp4.tmp`) and final media
   where observable, resume an interrupted import, force-quit/relaunch, and
   repeat read-back after another in-place update. Check every surviving
   previous/recovered segment. Verify an unrelated synthetic Documents sentinel
   and the manifests have not acquired exclusion from this module.
4. In a development-only fixture, flip one byte without changing file size,
   truncate another segment, and separately corrupt a checksum sidecar. Reopen:
   affected files must resolve to no URI, intact segments must still review,
   the incomplete-recovery warning must appear where supported, and affected /
   unaccounted media must stay on disk. Exercise Repair and tombstone-first
   explicit discard; interruption must not delete another take or change Reader.
5. Measure actual device peak memory, verification duration and UI responsiveness
   for 5/15/30-minute synthetic takes, plus recording interruption and restart.
   Hashing is bounded-memory and yields between chunks; actual long-take device
   latency remains an unresolved measurement gate. Never claim validated
   stitched continuation.
6. Repeat storage/integrity/interruption scenarios on a physical Android
   development build. Apple backup flag verification applies only to iPhone.

| Evidence field | Required value |
| --- | --- |
| Tester / UTC timestamp | Not yet recorded |
| Device model / device identifier alias | Not yet recorded; synthetic alias only |
| iOS or Android version / build | Not yet recorded |
| App version / build number / Git revision | Not yet recorded |
| Xcode / Expo SDK / development build configuration | Not yet recorded (source SDK is 57) |
| Upgrade source build / install method | Not yet recorded |
| Synthetic fixture IDs / segment count / bytes | Not yet recorded |
| Per-file before/after flag read-back and unrelated sentinel | Not yet recorded |
| Expected/actual SHA-256 and corruption outcomes | Not yet recorded |
| Restart/update/pending/backup/Repair outcomes | Not yet recorded |
| Peak memory / verification latency / playback result | Not yet recorded |
| Evidence attachment and pass/fail per step | Not yet recorded |

## Coordinator integration

Existing native playback/continuation paths already resolve through the verified
boundary. Future upload must verify immediately before consuming media; holding
an already resolved URI indefinitely is not integrity verification. Preserve
`mediaChecksums` during record updates and backup handling. Do not expose
`backupExclusionStatus()` in production UI or logs. Partial corruption uses the
existing `recoveryIncomplete` surface; new zero-playable-part copy or destructive
recovery, camera segment duration/countdown, stitching and physical-device gates
remain outside this worker's files.

Official references fetched before Expo/native API changes:
[Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/),
[SDK 57 FileSystem](https://docs.expo.dev/versions/v57.0.0/sdk/filesystem/),
[Expo local modules](https://docs.expo.dev/modules/get-started/),
[Expo module API](https://docs.expo.dev/modules/module-api/),
[Expo documentation index](https://docs.expo.dev/llms.txt), and
[Apple backup resource value](https://developer.apple.com/documentation/foundation/urlresourcevalues/isexcludedfrombackup).
