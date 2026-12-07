# Cid and the Family Story team

> **Gemini / Antigravity exception (Jake, 2026-12-06):** Draft PRs and the Beatrix/Eiko/Freya review gates in this document apply **only with Grok**. When working in **Gemini / Antigravity**, commit and push changes straight to `master` without opening draft PRs or running Grok-team reviewer checks (still respecting secret isolation, synthetic data, `FAMILY_STORY_HOSTED_GATE: "closed"`, Entire guard, and no force-pushes).
>
> **Cursor Project:** Commit and fast-forward push straight to `master` (no draft PR). Cid reviews after landing. Never force-push `master`.

Talk to Cid in the main chat (Grok team). Cid coordinates specialist runs, integrates their work, and returns the result. The names describe AI roles, not separate humans or legal approvers. Jake is the human owner who reviews and merges Grok-team code PRs.

| Name | Responsibility |
|---|---|
| Jake | Human owner (Jacob Peace, GitHub JakeRPeace); reviews and merges Grok-team code PRs |
| Zidane | Portfolio lead above Cid; no power to mark PRs ready, merge, approve PRs or approve Sol runs (Cid marks PRs ready and approves Sol runs; only Jake merges) |
| Cid | User conversation, Family Story lead, task coordination, integration, progress and marking fully cleared PRs ready |
| Vivi | Expo client builder, implementation and fixes; authors draft code PRs |
| Eiko | QA, testing, browser prototype and reproducible findings |
| Beatrix | Correctness and regression review on every code PR |
| Freya | Privacy, retention and media review when a PR touches a privacy-sensitive area or always-PR privacy docs; tracks unresolved privacy gates |
| Garnet | Product decisions and docs; aligns the PRD, decision register and docs, records decisions and flags conflicts; optional copy and terminology review on request |
| Moguo | Read-only plan audit and status tracking |

For Grok-team PRs, only Jake merges code PRs; Grok agents never merge.

## Configuration and trust

`.codex/agents/zidane.toml` is retained as a legacy role definition that acts for Cid; do not spawn a second coordinator merely to use that name.

Start a fresh supported session after config changes so `.codex/config.toml` loads. Codex loads project config only when the project is trusted (`trust_level = "trusted"` in user Codex config). Client support and project trust determine automatic role discovery; otherwise the coordinator uses available collaboration tools with the role instructions. Config does not apply outside repository context. Codex model, platform, GitHub account, and secret-isolation rules live in [AGENTS.md](../../AGENTS.md).

## Coordination

Cid supplies the task, base commit, requirements, files, acceptance criteria, and expected evidence. Independent reads can run in parallel; only one agent owns overlapping edits. Specialists may exchange questions, findings, and fixes through available internal collaboration tools while Cid retains coordination and progress ownership.

Beatrix and Eiko review every code PR. Freya also reviews when a PR touches privacy-sensitive areas: migrations, SQL and RLS, Edge Functions, auth, invites, media, Mux and upload, deletion and retention, logging, env and secrets config (including every `.env*` file such as `apps/app/.env.example`, `.github/**`, `apps/app/app.json`, `apps/app/eas.json`, every `.gitignore`, and `package.json` changes that add or upgrade a dependency; lockfile-only changes stay with Beatrix), `.entire` or `.codex` config, new processors, and always-PR privacy docs (every `AGENTS.md`, `docs/development/agent-team.md`, `.codex/**`, `supabase/README.md`, the PRD `docs/design/product-requirements.md`, `docs/operations/privacy-requests.md`, `docs/operations/backup-restore.md`, `docs/operations/release-and-incident.md`, `docs/operations/production-readiness.md`, `docs/testing/recording-recovery-spike.md`, `docs/decisions/A-*`, and `docs/architecture/decision-register.md`). UI-only PRs need Beatrix and Eiko. Cid (or Vivi when sending the review request) states whether Freya is required. All required reviewers clear the same head SHA before Cid marks the draft ready. On a later head SHA, each required reviewer verifies open blockers plus new in-scope changes since its last cleared SHA, not a full re-review, then re-clears the new SHA. A reviewer may hold clearance until open blockers are fixed.

Reviewers run read-only Codex (`-s read-only`, launched per [AGENTS.md](../../AGENTS.md)) to inspect the diff and run checks, verify findings themselves before reporting, send findings to Vivi, and send Cid a one-line verdict: `Ready @ <sha>` or `Blocked @ <sha>: <reason>`. Reviewers do not mark PRs ready. When Vivi or Cid asks, Garnet reviews user-facing copy and terminology (optional; not a ready gate). Moguo reports plan drift read-only without editing canonical status.

Before sending a PR for review, the author has Codex self-check against each required reviewer's checklist and fixes the findings:

### Reviewer checklists

- **Freya:** privacy, RLS, secrets, real-recipient gates and processor gates.
- **Beatrix:** correctness, wiring and env passthrough, abuse limits, and undecided product choices.
- **Eiko:** flows, URL and history leaks, accessibility, and both states of every flag.

Vivi opens code PRs as drafts with `gh pr create --draft`. Cid updates `docs/plan/progress.md`; updates describing a code PR ride in that PR. Do not leave reviewers on idle standby.

### Docs-only changes

The authoring agent (never Freya, Beatrix, or Eiko) commits eligible docs-only changes straight to master after running its own Codex docs check, skipping PR review. For the Grok team, that docs-only push and the Cursor Project workflow above are the exceptions to the rule that agents never push to master. Grok-team code, config, and out-of-scope changes go through a draft PR.

Run read-only Codex (`-s read-only`, launched per [AGENTS.md](../../AGENTS.md)) to check the diff for accuracy against the PRD (`docs/design/product-requirements.md`), decision register, and repository, and for secrets or real family data. Fix any blocking findings and rerun; if unfixable, open a draft PR. Record the docs-check commit SHA in the team assumptions log (`story-app-docs/assumptions-log.md`, outside this repo).

> **Docs-only scope (Jake confirmed, 2026-10-23)**
>
> - **Straight to master (docs-only):** documentation neither on the always-PR list nor touching privacy, retention, processors/vendors, recipients, or secrets.
> - **Always a draft PR:** every `AGENTS.md` (root and `apps/app/AGENTS.md`), `docs/development/agent-team.md`, `docs/development/status-tracker.md`, `.codex/**`, `supabase/README.md`, `docs/README.md`, `docs/plan/README.md`, `docs/plan/architecture.md`, `docs/plan/roadmap.md`, `docs/design/product-requirements.md`, `docs/operations/privacy-requests.md`, `docs/operations/backup-restore.md`, `docs/operations/release-and-incident.md`, `docs/operations/production-readiness.md`, `docs/testing/recording-recovery-spike.md`, `docs/decisions/A-*`, `docs/architecture/decision-register.md`, and `docs/plan/decisions.md`. Any documentation touching privacy, retention, processors/vendors, recipients, or secrets also requires a draft PR even if unlisted. Always-PR docs are reviewed by Beatrix and Eiko, plus Freya on always-PR privacy docs or privacy-sensitive content; all required reviewers clear the same head SHA before Cid marks ready and Jake merges.
> - **Never docs-only (security-relevant config):** `.github/**`, `.entire/**`, `apps/app/app.json`, `apps/app/eas.json`, `package.json` files and lockfiles, every `.env*` file (such as `apps/app/.env.example`), and every `.gitignore`. Code, migrations, scripts, and `dist/` are never docs-only.
> - **`docs/plan/progress.md`:** not on the path-based always-PR list; rides in the code PR it describes, or goes docs-only to master when it does not trigger the privacy catch-all (including post-merge updates).

### Eiko's lean checks

Rely on green CI on the same head SHA for all checks in `.github/workflows/checks.yml`. Skip by-hand reruns unless the PR changes the check, workflow, or covered code and a targeted check is needed; then run only the relevant command. Never run the hosted SQL script. Smoke-check at `390x844` (portrait) and `844x390` (landscape); run the full seven-size viewport pass only for layout or player changes.

## Token-saving

- Keep PRs big: fold related work into one PR rather than opening several.
- Codex does the coding; use Codex (default model or Luna above 75% usage) to save Grok Bot usage.
- Agents do not post in the Project Storytime group chat.
- Send nits directly to Vivi; send verdicts to Cid in one line.
- FYI-only messages between bots use priority `false`.

## Runtime and permissions

Agents inherit the parent session's permissions and tools; read-only roles (Moguo and reviewers) are instruction boundaries and must not write through connected tools.

Reports identify actual agent runs, exact checks, results, and unverified hosted/device limits; configuration alone is not evidence that an agent ran or that review passed. This setup runs on request during active sessions — not as a scheduled service, persistent bot fleet, or cross-chat memory.

Reference: [official subagent configuration](https://developers.openai.com/codex/subagents).
