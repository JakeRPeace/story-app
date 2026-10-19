# Local baseline — 2026-10-17

Source: `d1828cb` (master through PR #59). Follow-up branch:
`codex/readiness-followups`. These results establish local behavior; they do
not establish hosted deployment or physical-device readiness.

## Results

| Check | Result |
|---|---|
| Locked dependency install | Passed, pnpm 10.34.7. |
| TypeScript (`tsc --noEmit`) | Passed. |
| Strict lint (`expo lint --max-warnings 0`) | Passed. |
| Web export | Passed; output under `/tmp/story-web-export`, leaving `dist/` intact. |
| Prototype checker | Passed. |
| Full `test:sweep` | Passed with the Node 26 navigator workaround below: 13,918 native/web crash points and 22 Deno function tests. |
| Development-login stripping | Passed: controls present in the development export and absent in the production export. |
| Chrome smoke check | Passed: signed-out Library, demo Reader sign-in, three accessible Bookshelves, Reader-only Story listing, Story playback, Back to originating Bookshelf, and sample draft review with recipient picker. |
| Local SQL/RLS suite | Not run: Docker socket access denied, including outside the Codex sandbox. |
| Hosted migration/RLS/deployment verification | Not performed. |
| Native recording, auth persistence, and iCloud exclusion | Not performed; physical-device evidence remains required. |

The sample video was observed playing (`paused=false`, time advancing, no
media error). The browser smoke check used synthetic fixture content only.
It did not validate camera capture, publish to hosted Storage, or cloud deletion.

## Runtime caveat

This machine defaults to Node 26.7.0. An unchanged `npm run test:sweep`
exited 13 in `scripts/test-story-notes.mjs` with an unsettled top-level await
after a simulated failed save. The web-store test encounters Node 26's global
`navigator.locks` rather than a browser host. The same test passes unchanged
on Node 22.23.3, matching the CI major version.

The complete sweep passed on Node 26 with:

```sh
cd apps/app
NODE_OPTIONS=--no-experimental-global-navigator npm run test:sweep
```

Prefer Node 22, as used by `.github/workflows/checks.yml`. Do not remove the
browser's cross-tab locking to accommodate a Node test environment.

## Follow-up evidence

- Reconcile the dated plan snapshot and merged-PR status with this source revision.
- Verify the actual hosted migration history through `0010` before applying
  anything; the repository includes several dated and partial deployment handoffs.
- Run the SQL suites with a working local Docker/PostgreSQL environment, then
  follow the hosted synthetic verification handoff.
- Complete the physical-device recovery checklist and the real-data gates.
