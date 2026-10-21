# Moguo — repository status tracker

Moguo, named after the Final Fantasy IX moogle, is the `moguo` Codex subagent that checks the plans against implementation and verification evidence. Its standalone role and instructions are defined in [the agent config](../../.codex/agents/moguo.toml); [project settings](../../.codex/config.toml) enable agent tools. [Zidane](agent-team.md) coordinates its work.

## Run a check

In a Codex session that supports custom agents and loads this trusted repository's project configuration, ask:

> Use the moguo subagent to check every roadmap item against master and report what is done, pending, blocked, or unverified. Include evidence and the next three actions.

Start a new session after merging the configuration if the current session has already loaded its agents. This does not install a scheduled bot or automatically run on pushes. It runs on request.

In a chat or client that does not load custom Codex agents, ask the assistant to delegate a read-only status audit using the `developer_instructions` in the agent config. The same instructions can also be followed directly when subagents are unavailable.

## What it reports

- UTC date, branch and exact commit being audited.
- Each roadmap item's documented status and independently assessed status.
- Evidence paths and PRs, remaining acceptance, and named dependencies.
- Stale tracker entries, conflicting claims, and changes since a supplied prior report.
- Three next actions and explicit verification limits.

A merged implementation is separate from passing checks, deployed backend state, physical-device validation, and operational readiness. Missing evidence is reported as unverified. No percentage-complete score is guessed.

## Permissions and output

The agent returns a report in chat. It does not edit the plan, post comments, create issues, deploy, install dependencies, execute scripts, or inspect secrets or family data. The role instructions prohibit writes, including through connected tools. Runtime permissions are inherited from the parent; this role does not establish an independent read-only sandbox.

The canonical tracker remains [progress.md](../plan/progress.md). Ask separately if you want a report saved or tracker changes proposed in a PR. Provide a previous report or base commit when you want a change summary.
