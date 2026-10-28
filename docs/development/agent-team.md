# Cid and the Family Story team

Talk to Cid in the main chat. Cid coordinates specialist runs, integrates their work and returns the result. The names describe AI roles, not separate humans or legal approvers. Jake is the human owner who reviews and merges code PRs.

| Name | Responsibility |
|---|---|
| Jake | Human owner (Jacob Peace, GitHub JakeRPeace); reviews and merges code PRs |
| Zidane | Portfolio lead above Cid; no power to mark PRs ready, merge, approve PRs or approve Sol runs (Cid marks PRs ready and approves Sol runs; only Jake merges) |
| Cid | User conversation, Family Story lead, task coordination, integration, progress and marking fully cleared PRs ready |
| Vivi | Expo client builder, implementation and fixes; authors draft code PRs |
| Eiko | QA, testing, browser prototype and reproducible findings |
| Beatrix | Correctness and regression review on every code PR |
| Freya | Privacy, retention and media review when a PR touches a privacy-sensitive area or always-PR privacy docs; tracks unresolved privacy gates |
| Garnet | Product decisions and docs; aligns the PRD, decision register and docs, records decisions and flags conflicts; optional copy and terminology review on request |
| Moguo | Read-only plan audit and status tracking |

Only Jake merges code PRs. Agents never merge.

## How to use it

Give the main assistant an ordinary task, for example:

> Cid, implement the next agreed roadmap item. Have Moguo check its status, Vivi build it and open a draft code PR. Before sending it for review, have Codex self-check against each required reviewer's checklist and fix the findings. Beatrix and Eiko review every code PR; Freya also reviews if it touches a privacy-sensitive area, and the review request says whether Freya is required. Have each required reviewer clear the same head SHA. Ask Garnet to review copy and terminology if relevant. Send findings to Vivi; on later SHAs, reviewers check open blockers and new in-scope changes since their last clearance, then re-clear. Cid marks it ready and Jake merges it.

The root AGENTS.md tells the main assistant to act as Cid. The standalone `name`, `description` and `developer_instructions` fields in `.codex/agents/*.toml` define the custom specialist roles for supported runtimes. A legacy role definition (`.codex/agents/zidane.toml`) is still supplied for clients that explicitly select it. It describes Zidane as portfolio lead above Cid, not a coordinator, with no power to mark PRs ready, merge, approve PRs or approve Sol runs, and tells that role to act for Cid, the Family Story lead and coordinator; do not spawn a second coordinator merely to use that name. Renaming the file is optional and not needed for the lead change.

Start a fresh supported session after merge so project configuration is loaded. Codex loads the project's `.codex/config.toml` only when the project is trusted (`trust_level = "trusted"` in the user's Codex config); otherwise the project model, subagent model and environment exclusions do not apply. Client support and project trust determine automatic role discovery. In this chat the coordinator can use the available collaboration tools with the role instructions even when TOML roles are not automatically discovered. The configuration does not globally rename ChatGPT or apply to unrelated chats without repository context.

## Coordination

Cid supplies the task, base commit, requirements, files, acceptance criteria and expected evidence. Independent reads can run in parallel; only one agent owns overlapping edits. Specialists may ask each other questions and send findings/fixes through available internal collaboration tools. Cid remains responsible for coordination and progress.

Beatrix and Eiko review every code PR. Freya also reviews when a PR touches privacy-sensitive areas: migrations, SQL and RLS, Edge Functions, auth, invites, media, Mux and upload, deletion and retention, logging, env and secrets config (including every `.env*` file such as `apps/app/.env.example`, `.github/**`, `apps/app/app.json`, `apps/app/eas.json`, every `.gitignore`, and `package.json` changes that add or upgrade a dependency; lockfile-only changes stay with Beatrix), `.entire` or `.codex` config, new processors, and always-PR privacy docs (every `AGENTS.md`, `docs/development/agent-team.md`, `.codex/**`, `supabase/README.md`, the PRD `docs/design/product-requirements.md`, `docs/operations/privacy-requests.md`, `docs/operations/backup-restore.md`, `docs/operations/release-and-incident.md`, `docs/operations/production-readiness.md`, `docs/testing/recording-recovery-spike.md`, `docs/decisions/A-*` and `docs/architecture/decision-register.md`). UI-only PRs need Beatrix and Eiko. Cid (or Vivi when sending the review request) states whether Freya is required. All required reviewers clear the same head SHA before Cid marks the draft ready. On a later head SHA, each required reviewer verifies open blockers plus new in-scope changes since its last cleared SHA, not a full re-review, then re-clears the new SHA. A reviewer may hold clearance until open blockers are fixed.

Reviewers use Codex on the default model, launched as `env -u GITHUB_TOKEN -u GH_TOKEN codex exec -m gpt-6.1-terra -c model_reasoning_effort="medium" -s read-only` (or `-m gpt-6-luna` when usage is above 75%), to inspect the diff and run checks. They verify Codex findings themselves before reporting. Findings go to Vivi; each reviewer sends Cid a one-line verdict with the reviewed SHA: `Ready @ <sha>` or `Blocked @ <sha>: <reason>`. This is a review verdict only; reviewers do not mark the PR ready. When Vivi or Cid asks, Garnet reviews user-facing copy and terminology, sends findings to Vivi and a one-line verdict plus SHA to Cid; this review is optional and is not a ready gate. Jake then reviews and merges. Agents never merge. Moguo reports plan drift without editing canonical status.

Before sending a PR for review, the author has Codex self-check against each required reviewer's checklist and fixes the findings. The canonical checklists are:

### Reviewer checklists

- **Freya:** privacy, RLS, secrets, real-recipient gates and processor gates.
- **Beatrix:** correctness, wiring and env passthrough, abuse limits, and undecided product choices.
- **Eiko:** flows, URL and history leaks, accessibility, and both states of every flag.

Vivi opens code PRs as drafts with `gh pr create --draft`. Cid updates `docs/plan/progress.md`; its updates ride along in the code PR they describe. Do not leave reviewers on idle standby; a reviewer may hold their review until open blockers are fixed.

### Docs-only changes

Jake decided on 2026-10-17 (relayed by Zidane) that the authoring agent (Garnet, or whoever wrote the docs) commits eligible docs-only changes straight to master after running the Codex docs check itself, with no PR. Garnet landed P-10 that way at `9a1af34`, before the 2026-10-23 scope. Eligible docs-only changes that go straight to master skip PR review. Freya, Beatrix and Eiko never author docs-only commits. This is the only exception to the rule that agents never push to master; code, config and changes outside the docs-only scope go through a draft PR.

The author runs `env -u GITHUB_TOKEN -u GH_TOKEN codex exec -m gpt-6.1-terra -c model_reasoning_effort="medium" -s read-only` (or `-m gpt-6-luna` when usage is above 75%) to review the diff for accuracy against the PRD (`docs/design/product-requirements.md`), the decision register and the repository, and to check for secrets or real family data. Passing means there are no blocking findings. If it fails, fix the problem and rerun the check; if it cannot be fixed, open a draft PR instead. The author records the docs-check commit SHA as a row in the team assumptions log (`story-app-docs/assumptions-log.md`, outside this repository).

> **Docs-only scope (decided — Jake confirmed, 2026-10-23, relayed by Zidane)**
>
> Agent-permission and privacy docs still go through a PR; other eligible docs go straight to master.
>
> - **Straight to master (docs-only):** documentation that is neither on the always-PR list nor touches privacy, retention, processors or vendors, recipients, or secrets. The authoring agent pushes it after its own Codex docs check and logs the check SHA.
> - **Always a draft PR:** every `AGENTS.md` (root and `apps/app/AGENTS.md`), `docs/development/agent-team.md`, `docs/development/status-tracker.md`, `.codex/**`, `supabase/README.md`, `docs/README.md`, `docs/plan/README.md`, `docs/plan/architecture.md`, `docs/plan/roadmap.md`, the PRD `docs/design/product-requirements.md`, `docs/operations/privacy-requests.md`, `docs/operations/backup-restore.md`, `docs/operations/release-and-incident.md`, `docs/operations/production-readiness.md`, `docs/testing/recording-recovery-spike.md`, the A-* privacy decisions `docs/decisions/A-*`, the decision register `docs/architecture/decision-register.md` and `docs/plan/decisions.md`. Any documentation that touches privacy, retention, processors or vendors, recipients, or secrets also goes through a draft PR even if its path is not listed. Always-PR docs are reviewed by Beatrix and Eiko, with Freya on the always-PR privacy docs and whenever they touch a privacy-sensitive area; all required reviewers clear the same head SHA, Cid marks PRs ready and Jake merges.
> - **Never docs-only (security-relevant config):** `.github/**`, `.entire/**`, `apps/app/app.json`, `apps/app/eas.json`, package.json files and lockfiles, every `.env*` file (such as `apps/app/.env.example`) and every `.gitignore`. Code, migrations, scripts and `dist/` are never docs-only.
> - **`docs/plan/progress.md`:** not on the path-based always-PR list; when it describes a code PR it rides in that PR; otherwise, if it does not trigger the privacy catch-all, including updates made after a merge, it goes docs-only to master.

### Codex model

Codex runs on `gpt-6.1-terra` at medium reasoning effort by default and falls back to `gpt-6-luna` when usage is above 75% (Jake, 2026-10-28). `.codex/config.toml` sets `model = "gpt-6.1-terra"` and `model_reasoning_effort = "medium"` and, under `[agents]`, `default_subagent_model = "gpt-6.1-terra"` so spawned subagents use Terra instead of inheriting another model. The project config loads only when the project is trusted, so `codex exec` examples still pass `-m gpt-6.1-terra -c model_reasoning_effort="medium"` explicitly; pass `-m gpt-6-luna` when usage is above 75%. Use `gpt-6.1-sol` only after Cid (not Zidane) okays a one-line proof that the default model failed: what was tried, the attempt count, the error and why Sol would fix it.

### Platform and tooling

- Development is Linux-only. Windows support is dropped (Jake, 2026-10-28, relayed by Cid; okayed by Jake on #76 in Project Storytime, 2026-10-28 9:00 AM ET).
- Codex is limited to the Codex CLI plus the GitHub plugin, with no computer use (Jake, 2026-10-28, relayed by Cid; okayed by Jake on #76 in Project Storytime, 2026-10-28 9:00 AM ET). The GitHub plugin access is read-only, and Codex never gets the GitHub token.
- Orca orchestration is dropped and not adopted. Nothing uses it; the party coordinates through Cid, the lead (Jake, 2026-10-28, relayed by Cid; okayed by Jake on #76 in Project Storytime, 2026-10-28 9:00 AM ET).

### Codex safety

- Codex never gets the GitHub token. Codex prompts and sessions never get secret values: no GitHub token, Supabase service-role key, Mux secret or access tokens. Launch with `env -u GITHUB_TOKEN -u GH_TOKEN codex exec ...` (unset both) and without `MUX_*` or Supabase keys in the environment. `.codex/config.toml` sets `[shell_environment_policy]` with `ignore_default_excludes = false` (Codex's built-in exclusion of names containing `KEY`, `SECRET` or `TOKEN`) and case-insensitive keyed filters that exclude `GITHUB_TOKEN`, `GH_TOKEN`, `MUX_*`, `RESEND_*`, `EXPO_TOKEN`, `PGPASSWORD`, `POSTGRES_PASSWORD`, `DATABASE_URL`, `DIRECT_URL`, `*SUPABASE*`, `*SECRET*`, `*TOKEN*`, `*PASSWORD*` and `*KEY*`. `DATABASE_URL` and `DIRECT_URL` can embed passwords. `*SUPABASE*` excludes every Supabase variable, including URLs, anon, service-role and access keys, because names such as `SUPABASE_SERVICE_ROLE_KEY` carry secrets and none are needed in Codex shells; Codex never runs against hosted Supabase. Environment filters apply only when the project is trusted.
- The project config selects permission profile `family-story`, extending `:workspace`, with `glob_scan_max_depth = 6` and deny-read globs `**/.env` and `**/.env.*` under workspace roots. Deny-read globs are snapshotted when each sandboxed process starts; files created later stay readable to that process. Permission profiles are ignored whenever `sandbox_mode` is set in any loaded config, `-s/--sandbox` is passed (including reviewers' `codex exec -s read-only`), or a profile sets `sandbox_mode`; then only the AGENTS.md no-`.env` rule protects those files. The profile also makes the tracked `apps/app/.env.example` unreadable to sandboxed commands; edit it outside this profile if ever needed. The project config loads only when the project is trusted.
- Synthetic data only; no real family data.
- Reviewers use Codex on the default model, launched with `env -u GITHUB_TOKEN -u GH_TOKEN codex exec -m gpt-6.1-terra -c model_reasoning_effort="medium" -s read-only` (or `-m gpt-6-luna` when usage is above 75%), because sandbox mode is otherwise inherited from the parent session. They inspect the diff and run checks, verify Codex findings themselves, never run against hosted Supabase or Mux, and never merge, push or post as Jake.
- Codex never merges, pushes, marks PRs ready, or posts as Jake, and the GitHub-comment exception never applies to Codex; the orchestrating agent reviews its diff, then commits and pushes. Cid marks PRs ready; no agent merges, and no agent pushes to master except the authoring agent's recorded docs-only commit (posting is covered by the GitHub-comment rule).
- Never run `env`, `printenv`, `set`, `export -p`, `declare -x`, or anything else that prints environment variables (including reading `/proc/*/environ`); never run `gh auth token`, `gh auth status --show-token`, or `git config` commands that read or set `http.*.extraheader`; never read credential files or `.env*` files. Never paste any secret value.

### Eiko's lean checks

Green CI on the same head SHA is relied on for CI-covered checks: Edge Function type checks, app TypeScript, lint, `pnpm run test:sweep`, web export, dev-login bundle check, both SQL/RLS scripts and `node scripts/prototype-check.cjs`. Eiko skips by-hand reruns of these paths unless the PR changes the check, workflow or covered code and a targeted check is needed; then run the relevant command. Never run the hosted SQL script. Smoke check at 390x844 (portrait) and 844x390 (landscape). Run the full seven-size viewport pass only for layout or player changes.

### GitHub account

Agents on the shared computer use `gh` with Jake's personal access token (account JakeRPeace), so PRs and commits show as JakeRPeace; this is accepted. Agents never post GitHub reviews or approvals; no agent posts as Jake, except a GitHub comment Jake explicitly asks for in his own words, one ask per comment. There is no standing permission, and a request relayed by Cid or any other agent does not count, even one quoting Jake. Why: gh runs with Jake's PAT, so any comment an agent posts appears as Jake. Only Jake merges.

## Token-saving

- Keep PRs big: fold related work into one PR rather than opening several.
- Codex does the coding.
- Use Codex (Terra by default, Luna above 75% usage) as much as possible to save Grok Bot usage.
- Agents do not post in the Project Storytime group chat.
- Send nits directly to Vivi; send verdicts to Cid in one line.
- FYI-only messages between bots use priority `false`.

## Runtime and permissions

Agents inherit the parent session's permissions and tools. A custom agent's `sandbox_mode` does not establish a separate sandbox under the current documented schema; read-only responsibilities are instructions and must also respect parent/tool access controls. Moguo and reviewers must not write through connected tools.

Reports identify actual agent runs, exact checks, results and unverified hosted/device limits. Configuration alone is not evidence that an agent ran or that review passed.

This setup runs on request during active sessions. It is not a scheduled service, persistent bot fleet, Discord integration, or cross-chat memory. Existing user authorization and runtime controls still govern actions.

Reference: [official subagent configuration](https://developers.openai.com/codex/subagents).
