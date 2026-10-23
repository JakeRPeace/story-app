# Zidane and the Family Story team

Talk to Zidane in the main chat. Zidane coordinates specialist runs, integrates their work and returns the result. The names describe AI roles, not separate humans or legal approvers. Jake is the human owner who reviews and merges code PRs.

| Name | Responsibility |
|---|---|
| Jake | Human owner (Jacob Peace, GitHub JakeRPeace); reviews and merges code PRs |
| Zidane | User conversation, party lead, task coordination, integration, progress and marking fully cleared PRs ready |
| Vivi | Expo client builder, implementation and fixes; authors draft code PRs |
| Eiko | QA, testing, browser prototype and reproducible findings |
| Beatrix | Code correctness and regression review |
| Freya | Privacy, retention and media review on every code PR; tracks unresolved privacy gates |
| Garnet | Product decisions and docs; aligns the PRD, decision register and docs, records decisions and flags conflicts; optional copy and terminology review on request |
| Moguo | Read-only plan audit and status tracking |

Only Jake merges code PRs. Agents never merge.

## How to use it

Give the main assistant an ordinary task, for example:

> Zidane, implement the next agreed roadmap item. Have Moguo check its status, Vivi build it and open a draft code PR, and Freya, Beatrix and Eiko review it in parallel at the same head SHA. Ask Garnet to review copy and terminology if relevant. Send findings to Vivi, re-clear all three reviews if the SHA changes, then have Zidane mark it ready and Jake merge it.

The root AGENTS.md tells the main assistant to act as Zidane. The standalone `name`, `description` and `developer_instructions` fields in `.codex/agents/*.toml` define the custom specialist roles for supported runtimes. A Zidane definition is also supplied for clients that explicitly select a coordinator; do not spawn a second coordinator merely to use that name.

Start a fresh supported session after merge so project configuration is loaded. Codex loads the project's `.codex/config.toml` only when the project is trusted (`trust_level = "trusted"` in the user's Codex config); otherwise the project model, subagent model and environment exclusions do not apply. Client support and project trust determine automatic role discovery. In this chat the coordinator can use the available collaboration tools with the role instructions even when TOML roles are not automatically discovered. The configuration does not globally rename ChatGPT or apply to unrelated chats without repository context.

## Coordination

Zidane supplies the task, base commit, requirements, files, acceptance criteria and expected evidence. Independent reads can run in parallel; only one agent owns overlapping edits. Specialists may ask each other questions and send findings/fixes through available internal collaboration tools. Zidane remains responsible for coordination and progress.

On every code PR, Freya (privacy), Beatrix (code review) and Eiko (QA) all review in parallel on the same head SHA. Any new head SHA needs all three to clear it again; a reviewer may hold their review until open blockers are fixed. Reviewers send findings to Vivi and send Zidane a one-line verdict with the reviewed SHA: `Ready @ <sha>` or `Blocked @ <sha>: <reason>`. When Vivi or Zidane asks, Garnet reviews user-facing copy and terminology, sends findings to Vivi and a one-line verdict plus SHA to Zidane; this review is optional and is not a ready gate. Zidane marks a PR ready only after Freya, Beatrix and Eiko have cleared the same SHA. Jake then reviews and merges. Agents never merge. Moguo reports plan drift without editing canonical status.

Vivi opens code PRs as drafts with `gh pr create --draft`. Zidane updates `docs/plan/progress.md`; its updates ride along in the code PR they describe. Do not leave reviewers on idle standby; a reviewer may hold their review until open blockers are fixed.

### Docs-only changes

Jake decided on 2026-10-17 (relayed by Zidane) that the authoring agent (Garnet, or whoever wrote the docs) commits eligible docs-only changes straight to master after running the Luna docs check itself, with no PR. Garnet landed P-10 that way at `9a1af34`. Docs-only changes skip code review. This is the only exception to the rule that agents never push to master; code, config and changes outside the docs-only scope go through a draft PR.

The author runs `codex exec -s read-only` on `gpt-6-luna` to review the diff for accuracy against the PRD (`docs/design/product-requirements.md`), the decision register and the repository, and to check for secrets or real family data. Passing means there are no blocking findings. If it fails, fix the problem and rerun the check; if it cannot be fixed, open a draft PR instead. The author records the docs-check commit SHA as a row in the team assumptions log (`story-app-docs/assumptions-log.md`, outside this repository). Updates to `docs/plan/progress.md` ride along in the code PR they describe.

> **Docs-only scope (decided — Jake confirmed, 2026-10-23, relayed by Zidane)**
>
> Agent-permission and privacy docs still go through a PR; other docs go straight to master.
>
> - **Straight to master (docs-only):** every other documentation file. The authoring agent pushes it after its own Luna docs check and logs the check SHA.
> - **Always a draft PR reviewed by Freya:** every `AGENTS.md` (root and `apps/app/AGENTS.md`), `docs/development/agent-team.md`, `.codex/**`, `supabase/README.md`, the A-* privacy decisions `docs/decisions/A-*`, the decision register `docs/architecture/decision-register.md`, and the decision index `docs/plan/decisions.md`.
> - **Never docs-only (security-relevant config):** `.github/**`, `apps/app/app.json`, `apps/app/eas.json`, package.json files and lockfiles, `.env.example` files (such as `apps/app/.env.example`), and `.gitignore`. Code, migrations, scripts and `dist/` are never docs-only.

### Codex model

Codex uses `gpt-6-luna`. `.codex/config.toml` sets `model = "gpt-6-luna"` and, under `[agents]`, `default_subagent_model = "gpt-6-luna"` so spawned subagents use Luna instead of inheriting another model. Use `gpt-6.1-sol` only after Zidane okays a one-line proof that Luna failed: what was tried, the attempt count, the error and why Sol would fix it.

### Codex safety

- Codex never gets the GitHub token. Codex prompts and sessions never get secret values: no GitHub token, Supabase service-role key, Mux secret or access tokens. Launch with `env -u GITHUB_TOKEN` and without `MUX_*` or Supabase keys in the environment; `.codex/config.toml` also sets `[shell_environment_policy]` to exclude them.
- Synthetic data only; no real family data.
- Reviewers' Codex runs are read-only: launch with `codex exec -s read-only`, because the sandbox mode is otherwise inherited from the parent session.
- Codex never merges, pushes, or posts as Jake.

### GitHub account

Agents on the shared computer use `gh` with Jake's personal access token (account JakeRPeace), so PRs and commits show as JakeRPeace; this is accepted. Agents never post GitHub comments, reviews or approvals unless Jake asks; only Jake merges.

## Token-saving

- Keep PRs big: fold related work into one PR rather than opening several.
- Codex does the coding.
- Use Codex on `gpt-6-luna` as much as possible to save Grok Bot usage.
- Agents do not post in the Project Storytime group chat.
- Send nits directly to Vivi; send verdicts to Zidane in one line.

## Runtime and permissions

Agents inherit the parent session's permissions and tools. A custom agent's `sandbox_mode` does not establish a separate sandbox under the current documented schema; read-only responsibilities are instructions and must also respect parent/tool access controls. Moguo and reviewers must not write through connected tools.

Reports identify actual agent runs, exact checks, results and unverified hosted/device limits. Configuration alone is not evidence that an agent ran or that review passed.

This setup runs on request during active sessions. It is not a scheduled service, persistent bot fleet, Discord integration, or cross-chat memory. Existing user authorization and runtime controls still govern actions.

Reference: [official subagent configuration](https://developers.openai.com/codex/subagents).
