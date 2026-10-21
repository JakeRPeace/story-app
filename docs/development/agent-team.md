# Zidane and the Family Story team

Talk to Zidane in the main chat. Zidane coordinates specialist runs, integrates their work and returns the result. The names describe AI roles, not separate humans or legal approvers.

| Name | Responsibility |
|---|---|
| Zidane | User conversation, task coordination, integration, PRs and progress |
| Vivi | Implementation and fixes |
| Eiko | Acceptance testing and reproducible QA findings |
| Beatrix | Code correctness and regression review |
| Freya | Privacy review and unresolved privacy gates |
| Moguo | Read-only plan audit and status tracking |

## How to use it

Give the main assistant an ordinary task, for example:

> Zidane, implement the next agreed roadmap item. Have Moguo check its status, Vivi build it, Eiko test it, and Beatrix and Freya review where relevant. Resolve findings together and open a draft PR.

The root AGENTS.md tells the main assistant to act as Zidane. The standalone `name`, `description` and `developer_instructions` fields in `.codex/agents/*.toml` define the custom specialist roles for supported runtimes. A Zidane definition is also supplied for clients that explicitly select a coordinator; do not spawn a second coordinator merely to use that name.

Start a fresh supported session after merge so project configuration is loaded. Client support and project trust determine automatic role discovery. In this chat the coordinator can use the available collaboration tools with the role instructions even when TOML roles are not automatically discovered. The configuration does not globally rename ChatGPT or apply to unrelated chats without repository context.

## Coordination

Zidane supplies the task, base commit, requirements, files, acceptance criteria and expected evidence. Independent reads can run in parallel; only one agent owns overlapping edits. Specialists may ask each other questions and send findings/fixes through available internal collaboration tools. Zidane remains responsible for decisions and progress.

Vivi implements. Eiko checks acceptance first. After QA blockers are resolved, Beatrix reviews code and Freya reviews privacy when relevant. Findings return to Vivi, followed by targeted rechecks. Moguo reports plan drift without editing canonical status. Zidane updates progress.md and opens a draft PR.

Reports identify actual agent runs, exact checks, results and unverified hosted/device limits. Configuration alone is not evidence that an agent ran or that review passed.

## Runtime and permissions

Agents inherit the parent session's permissions and tools. A custom agent's `sandbox_mode` does not establish a separate sandbox under the current documented schema; read-only responsibilities are instructions and must also respect parent/tool access controls. Moguo and reviewers must not write through connected tools.

This setup runs on request during active sessions. It is not a scheduled service, persistent bot fleet, Discord integration, or cross-chat memory. No tokens or external accounts are required merely to store these definitions. Existing user authorization and runtime controls still govern actions.

Reference: [official subagent configuration](https://developers.openai.com/codex/subagents).
