# Family Story project plan

This plan records the current app, decisions, progress, and concrete work specs. The PRD is the source of truth for product behavior and copy; architecture and decision records describe implementation boundaries and gates.

## Plan index

- [Current state](current-state.md) — what is implemented and what is planned.
- [Progress](progress.md) — merged PRs, roadmap status, blockers, and tracking workflow.
- [Architecture](architecture.md) — the local implementation, replaceable seams, and cloud direction.
- [Decisions](decisions.md) — dated choices and logged assumptions.
- [Roadmap](roadmap.md) — full work items, including behavior specs and exact verification commands.
- [Open questions](open-questions.md) — the remaining decisions for Jake.
- [Local baseline](../testing/local-baseline-2026-10-17.md) — checks against master through PR #59, including environment limitations.
- [Production readiness](../operations/production-readiness.md) — deployment evidence and draft operational runbooks; gates remain open.
- [Starting prompt](starting-prompt.md) — an optional prompt for roadmap item 1.

## Develop the app

### Working rules

- Before work starts, give the coding assistant the complete roadmap item: Context, exact files and modules, acceptance criteria, Behavior spec, verification commands, and Gotchas.
- Follow the PRD for user-facing behavior and exact copy wherever it defines them. Follow the decision register and the dated A-04, A-05, A-06, and A-08 records for architecture, deletion, recovery, and privacy.
- Keep the current local StoryRepository and AuthProvider implementations available behind their seams. The next milestone after navigation, UI, and draft work is Supabase Auth and database plus Mux video on free tiers.
- Keep Story data behind StoryRepository and drafts behind RecordingRepository. Screens do not call storage or vendor SDKs directly.
- Use only synthetic fixtures, accounts, names, photos, recordings, screenshots, and validation evidence. Never use real family media or real child names.
- Do not use real family media in cloud work until Freya's privacy sign-off and the A-08 vendor, region, deletion, backup, and processor gates are satisfied. Do not use real family media on iOS until the saved-recording iCloud backup exclusion is verified on a physical iPhone.
- Put credentials in the relevant local or managed environment. Never commit keys, tokens, or secrets.
- Run pnpm commands from apps/app. Expo Go cannot load custom native modules; native modules and config plugins require a development build.
- Preserve the browser prototype. Never edit or regenerate dist/. Write web export output under /tmp.
- Every PR must update [progress.md](progress.md) with its link, status, result, and any remaining blocker.
- Use the PRD terms Your Library, Bookshelf, Story, Reader, Parent, and Book. Library means the collection of Bookshelves, never one Bookshelf.
- Record new choices in [decisions.md](decisions.md). Log each new assumption in the team assumptions log (outside the repo) and label it “Assumption (logged)” in the plan. Keep genuinely open decisions in [open-questions.md](open-questions.md).

### Verification commands

Run these from apps/app. The package.json scripts checked for this plan include lint, test:sweep, and check:dev-login. There is no prototype-check.cjs under apps/app; the actual script is two directories above it.

~~~sh
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec expo lint --max-warnings 0
pnpm exec expo export --platform web --output-dir /tmp/story-web-export
pnpm run test:sweep
node ../../scripts/prototype-check.cjs
~~~

For AuthProvider or development-login changes, also run:

~~~sh
pnpm run check:dev-login
~~~

For items that add or change native modules or config plugins, build and verify on physical devices with a development build. From apps/app, use pnpm exec expo run:ios on macOS with Xcode and pnpm exec expo run:android with the Android SDK. Expo Go is not a substitute for those checks.

### Review and PR process

- The coding assistant receives the complete item spec before implementation begins.
- Reviews run in this order: Eiko (QA) first; then Beatrix (code review) and Freya (privacy) only when the change needs them.
- Fix earlier blockers before requesting another review. Do not ask a reviewer to recheck while an earlier blocker remains.
- Reviewers send findings directly to the builder. The lead receives only “ready” or “blocked.”
- Do not leave people on idle standby; start the next useful work when the current work is waiting on a specific blocker.
- Make each PR as large as the item reasonably needs to be. Jake prefers fewer PRs to merge, so do not split a coherent item just to make smaller PRs.
- Open PRs as drafts with a summary, acceptance criteria, and the exact checks run. Keep them draft until review is complete. Do not push to master, force-push, or merge.

The Expo app is in [apps/app](../../apps/app/). The prototype check is [scripts/prototype-check.cjs](../../scripts/prototype-check.cjs). See the [root README](../../README.md) for local run instructions.
