# Zidane and the Family Story team

Talk to Zidane in the main chat. Zidane coordinates specialist runs, integrates their work and returns the result. The names describe AI roles, not separate humans or legal approvers. Jake is the human owner who reviews and merges code PRs.

| Name | Responsibility |
|---|---|
| Jake | Human owner (Jacob Peace, GitHub JakeRPeace); reviews and merges code PRs |
| Zidane | User conversation, party lead, task coordination, integration, progress and marking cleared PRs ready |
| Vivi | Expo client builder, implementation and fixes; authors draft code PRs |
| Eiko | QA, testing, browser prototype and reproducible findings |
| Beatrix | Code correctness and regression review |
| Freya | Privacy, retention and media review; tracks unresolved privacy gates |
| Garnet | Product decisions and docs; aligns the PRD, decision register and docs, reviews copy and terminology, records decisions and flags conflicts |
| Moguo | Read-only plan audit and status tracking |

Only Jake merges code PRs. Agents never merge.

## How to use it

Give the main assistant an ordinary task, for example:

> Zidane, implement the next agreed roadmap item. Have Moguo check its status, Vivi build it and open a draft code PR, and Freya, Beatrix and Eiko review it in parallel at the same head SHA. Ask Garnet to review copy and terminology if relevant. Send findings to Vivi, re-clear all three reviews if the SHA changes, then have Zidane mark it ready and Jake merge it.

The root AGENTS.md tells the main assistant to act as Zidane. The standalone `name`, `description` and `developer_instructions` fields in `.codex/agents/*.toml` define the custom specialist roles for supported runtimes. A Zidane definition is also supplied for clients that explicitly select a coordinator; do not spawn a second coordinator merely to use that name.

Start a fresh supported session after merge so project configuration is loaded. Client support and project trust determine automatic role discovery. In this chat the coordinator can use the available collaboration tools with the role instructions even when TOML roles are not automatically discovered. The configuration does not globally rename ChatGPT or apply to unrelated chats without repository context.

## Coordination

Zidane supplies the task, base commit, requirements, files, acceptance criteria and expected evidence. Independent reads can run in parallel; only one agent owns overlapping edits. Specialists may ask each other questions and send findings/fixes through available internal collaboration tools. Zidane remains responsible for coordination and progress.

Vivi implements and authors code PRs, opening each as a draft with `gh pr create --draft`. Freya, Beatrix and Eiko review in parallel. Each must clear the same head SHA before the PR can leave draft; if the SHA changes, all three clearances must be reconfirmed for the new SHA. Reviewers send findings to Vivi and send Zidane a one-line verdict with the reviewed SHA: `Ready @ <sha>` or `Blocked @ <sha>: <reason>`. When Vivi or Zidane asks, Garnet reviews user-facing copy and terminology, sends findings to Vivi and a one-line verdict plus SHA to Zidane; this is not a required ready gate. Moguo reports plan drift without editing canonical status. Zidane updates `docs/plan/progress.md` and marks a PR ready only after the three required clearances match the same SHA. Jake then reviews and merges. Agents never merge.

### Docs-only changes

Docs-only changes are committed straight to master after a docs check by Codex on `gpt-6-luna`; they do not use a PR. Changes touching code, config (including `.codex/`), migrations, scripts or `dist/` use a draft code PR.

### Codex model

`.codex/config.toml` sets `model = "gpt-6-luna"` as the project default. Use `gpt-6.1-sol` only after showing Zidane what was tried with Luna, the errors, why Sol would fix them, and receiving Zidane's approval.

Reports identify actual agent runs, exact checks, results and unverified hosted/device limits. Configuration alone is not evidence that an agent ran or that review passed.

## Runtime and permissions

Agents inherit the parent session's permissions and tools. A custom agent's `sandbox_mode` does not establish a separate sandbox under the current documented schema; read-only responsibilities are instructions and must also respect parent/tool access controls. Moguo and reviewers must not write through connected tools.

This setup runs on request during active sessions. It is not a scheduled service, persistent bot fleet, Discord integration, or cross-chat memory. No tokens or external accounts are required merely to store these definitions. Existing user authorization and runtime controls still govern actions.

Reference: [official subagent configuration](https://developers.openai.com/codex/subagents).
