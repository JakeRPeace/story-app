# Implementation tracking and project documentation

**Reviewed:** 2026-09-24  
**Status:** Recommended workflow; tool choice remains open.

## Recommendation for this project now

Use **GitHub Issues and one GitHub Projects board** as the implementation work queue. Keep lasting product and technical decisions in Markdown in this repository. Treat **Entire as an optional AI-session trace and recovery layer**, not as a task tracker. Defer Linear until there is a team workflow that benefits from its separate planning space.

This keeps each kind of information in one clear home:

| Information | Home | What belongs there |
|---|---|---|
| Product scope and behavior | `docs/product-requirements.md` | User roles, journeys, MVP boundaries, privacy expectations, and unresolved product questions |
| Architecture and open choices | `docs/architecture/` | Platform recommendation, decision register, and later accepted architecture decision records |
| Current setup and milestone intent | `README.md` and this guide | How to orient yourself in the repo, where the active client lives, and how work is tracked |
| Tasks, bugs, and progress | GitHub Issues + a GitHub Projects board | Concrete work items with acceptance criteria, status, labels, and links to code/PRs |
| AI work provenance | Entire, if enabled after privacy review | Prompts, responses, files touched, and checkpoints linked to Git commits |

## GitHub Issues and Projects

The source code is already on GitHub, so this is the lowest-friction place to track tasks and connect them to commits and pull requests. GitHub documents Issues as trackable work items and Projects as board, table, and roadmap views over that work. ([GitHub work-planning guide](https://docs.github.com/en/get-started/start-your-journey/planning-your-work))

Start with one project called **Family Story MVP** and a small board: `Backlog`, `Ready`, `In progress`, and `Done`. Use a few labels such as `feature`, `bug`, `architecture`, `spike`, and `docs`. Create issues for meaningful outcomes; avoid making an issue for every tiny code change. Each issue should have a short reason, expected behavior, acceptance criteria, and any related decision or PR link.

Group the near-term work around these milestones:

1. **Expo foundation:** create the app under `apps/app/`, confirm iOS/Android/web startup, and preserve the existing browser prototype.
2. **Bookshelf and Story Player:** browse fixture Stories and play one on mobile and web, with accessible browser controls.
3. **Recording recovery spike:** record on real iOS and Android devices, save a durable draft, and verify recovery after backgrounding and app restart.
4. **Persistent Story slice:** after backend, sign-in, and retention choices, record and upload one Story, retry safely, and play it for an authorized Parent on mobile and web.

The first two items can be small GitHub Project milestones or issue groups; reserve a release milestone for work that has an actual target version/date. Link any issue that changes a durable product or architecture decision to the relevant Markdown document.

## Where Linear fits

Linear is a strong dedicated product-work tracker: its issues can be grouped into projects and milestones, with board/list/timeline views and project updates. ([Linear projects](https://linear.app/docs/projects), [Linear milestones](https://linear.app/docs/project-milestones))

It becomes attractive when several people need regular backlog grooming, cycles, cross-project planning, ownership, and status reporting. For this early single-repository project, it would add another place to maintain and another account/workflow before those needs are established. If the project moves to Linear later, designate it as the task source of truth and link its issues to GitHub commits and PRs; do not maintain parallel task lists in Linear and GitHub.

## Where Entire fits

Entire captures AI-agent session context and links checkpoints to Git history; its project describes prompts, responses, files touched, tool calls, and token usage as searchable session records. That can help explain why code changed or resume agent work. It does not replace an issue backlog, product specification, or decision register. ([Entire CLI](https://github.com/entireio/cli))

Treat Entire as optional provenance. Its official security notes say transcripts live in Git checkpoint refs, are visible to anyone if the repository is public, and use best-effort secret redaction. Review its [security and privacy documentation](https://github.com/entireio/cli/blob/main/docs/security-and-privacy.md) before relying on it. Do not put child names, family recordings, production data, or credentials in prompts or test fixtures; use invented sample data.

Entire is enabled for this repository through `.entire/settings.json` and Codex hooks in `.codex/hooks.json`. After approving the hooks, start a fresh Codex session in this checkout; sessions that were already running do not load newly installed hooks. Make a file change in an agent session, commit it, and confirm it appears in `entire checkpoint list`. On Windows, Entire may still report hook trust as pending despite Codex recording the approvals; this matches the open [Entire CLI issue #1761](https://github.com/entireio/cli/issues/1761) about single-quoted TOML state keys. This checkout has both GitHub (`origin`) and Entire remotes, so check `entire status --detailed` to confirm where checkpoint refs will sync before relying on remote history.

## Markdown documentation to keep

Keep a small set of documents with distinct jobs:

- **Product requirements:** behavior and scope, updated when user-facing requirements change.
- **Decision register:** the current list of open decisions, with status and the milestone that needs each answer.
- **Architecture decision records (ADRs):** one short file for each consequential choice once accepted, such as the client platform, authentication model, or media-storage/upload design. Include context, chosen option, alternatives considered, consequences, validation, and date. The decision register should link to an ADR instead of repeating the whole rationale.
- **README:** project orientation, prototype instructions, app instructions once the Expo scaffold exists, and links to the durable docs.
- **Runbooks:** add deployment, release, backup/restore, privacy request, and incident procedures when those systems exist.

Avoid a hand-maintained Markdown task backlog once GitHub Issues is active. It drifts away from issue status and duplicates the same work.

## Suggested first issue set

When implementation begins, create these as small issues under the first milestone:

- Scaffold the Expo Router/TypeScript app under `apps/app/` without replacing `dist/` or its prototype server.
- Add a Bookshelf route and Story Player route using fixture data and a sample video; verify the same route structure on iOS, Android, and web.
- Add a short camera spike that copies a recorded clip out of cache into durable app-managed storage and recovers it after app relaunch on both mobile platforms.
- Record the spike result and update the decision register before choosing a production media-upload service.

Wait to create backend-provider or permanent data-model issues until the account, authorization, deletion/retention, and recovery decisions are resolved.
