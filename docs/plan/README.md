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
- Keep the current local StoryRepository and AuthProvider implementations available behind their seams. The next milestone after navigation, UI, and draft work is Supabase Auth and database plus Mux video on free tiers. That UI-first ordering is superseded (Jake, 2026-10-28, relayed by Cid; okayed by Jake on #76 in Project Storytime, 2026-10-28 9:00 AM ET): Supabase and Mux work started on 2026-10-15.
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

- **Gemini / Antigravity (Jake, 2026-12-06):** Commit and push changes straight to `master` without draft PRs; the draft-PR and Beatrix/Eiko/Freya review checks below apply **only with Grok**.
- **Cursor Project:** Commit and fast-forward push straight to `master` (no draft PR). Cid reviews after landing. Never force-push `master`. The Grok-team draft-PR rules below do not apply to that workflow.
- The coding assistant receives the complete item spec before implementation begins.
- Beatrix (code review) and Eiko (QA) review every code PR. Freya (privacy) also reviews when a PR touches a privacy-sensitive area: migrations, SQL and RLS, Edge Functions, auth, invites, media, Mux and upload, deletion and retention, logging, env and secrets config (including every `.env*` file such as `apps/app/.env.example`, `.github/**`, `apps/app/app.json`, `apps/app/eas.json`, every `.gitignore`, and `package.json` changes that add or upgrade a dependency; lockfile-only changes stay with Beatrix), `.entire` or `.codex` config, new processors, and always-PR privacy docs (every `AGENTS.md`, `docs/development/agent-team.md`, `.codex/**`, `supabase/README.md`, the PRD `docs/design/product-requirements.md`, `docs/operations/privacy-requests.md`, `docs/operations/backup-restore.md`, `docs/operations/release-and-incident.md`, `docs/operations/production-readiness.md`, `docs/testing/recording-recovery-spike.md`, `docs/decisions/A-*` and `docs/architecture/decision-register.md`). The review request says whether Freya is required. All required reviewers review in parallel on the same head SHA (Jake, 2026-10-23, relayed by Zidane; see [decisions](decisions.md)).
- Any new head SHA needs every required reviewer to clear it again, checking only open blockers plus new in-scope changes; a reviewer may hold their review until open blockers are fixed.
- Before review, the author self-checks with Codex (Terra by default, Luna above 75% usage) against each required reviewer's checklist and fixes the findings. Reviewers use read-only Codex to read the diff and send one-line verdicts. Eiko skips by-hand testing of paths CI covers.
- Reviewers send findings to the builder, Vivi. Cid receives a one-line `Ready @ <sha>` or `Blocked @ <sha>: <reason>` verdict with the reviewed SHA. Garnet's copy and terminology review is optional, on request, and not a ready gate.
- Do not leave people on idle standby; start the next useful work when the current work is waiting on a specific blocker.
- Make each PR as large as the item reasonably needs to be. Jake prefers fewer PRs to merge, so do not split a coherent item just to make smaller PRs.
- Open PRs as drafts with a summary, acceptance criteria, and the exact checks run. Keep them draft until every required reviewer has cleared the same SHA. Cid marks them ready; only Jake merges. On the Grok team, code, config, migrations, scripts and `dist/` do not go to master directly. The Cursor Project pushes those straight to `master` and Cid reviews after landing. Agent-permission and privacy docs still need a draft PR: every `AGENTS.md` (root and `apps/app/AGENTS.md`), `docs/development/agent-team.md`, `docs/development/status-tracker.md`, `.codex/**`, `supabase/README.md`, `docs/README.md`, this file, the PRD `docs/design/product-requirements.md`, `docs/operations/privacy-requests.md`, `docs/operations/backup-restore.md`, `docs/operations/release-and-incident.md`, `docs/operations/production-readiness.md`, `docs/testing/recording-recovery-spike.md`, the A-* privacy decisions `docs/decisions/A-*`, the decision register `docs/architecture/decision-register.md` and `docs/plan/decisions.md` ([scope](../development/agent-team.md#docs-only-changes), Jake confirmed 2026-10-23). Always-PR docs PRs follow the normal PR flow (Beatrix and Eiko, plus Freya on the always-PR privacy docs and whenever they touch a privacy-sensitive area, clear the same SHA; Cid marks PRs ready; Jake merges). Security config is never docs-only: `.github/**`, `.entire/**`, `apps/app/app.json`, `apps/app/eas.json`, package.json files and lockfiles, every `.env*` file (such as `apps/app/.env.example`) and every `.gitignore`. All other docs are pushed straight to master by the authoring agent after its own Codex docs check, with the check SHA logged. Do not force-push.

The Expo app is in [apps/app](../../apps/app/). The prototype check is [scripts/prototype-check.cjs](../../scripts/prototype-check.cjs). See the [root README](../../README.md) for local run instructions.
