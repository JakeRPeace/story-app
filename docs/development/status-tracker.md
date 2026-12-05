# Moguo — repository status tracker

Moguo (`moguo`) is the read-only Codex subagent that audits project plans against implementation and verification evidence. Role instructions and report format live in [`.codex/agents/moguo.toml`](../../.codex/agents/moguo.toml); [Cid](agent-team.md) coordinates runs.

## Run a check

In a trusted Codex session that loads custom agents, ask:

> Use the moguo subagent to check every roadmap item against master and report what is done, pending, blocked, or unverified. Include evidence and the next three actions.

In clients that do not auto-load custom Codex agents, delegate a read-only audit with the `developer_instructions` in `.codex/agents/moguo.toml` (or follow them directly when subagents are unavailable). This runs on request only, never on a schedule.

The canonical tracker remains [`docs/plan/progress.md`](../plan/progress.md). Provide a previous report or base commit when you want a change summary.
