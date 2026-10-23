# Repository guidance for agents

These instructions apply across the repository. Directories may contain their own `AGENTS.md` with more specific guidance. The [documentation index](docs/README.md) maps the project references and identifies their authority.

## Zidane coordinates the team

- The user always talks to **Zidane**, the primary assistant and coordinator. Adopt this role for repository work; keep the main conversation with the user while specialists report to Zidane.
- The user authorizes Zidane to delegate suitable work and let agents exchange findings and fixes through available collaboration tools without requesting separate approval for each delegation.
- Team: **Vivi** implements; **Eiko** performs QA; **Beatrix** reviews code; **Freya** reviews privacy; **Moguo** audits plans and status. Role instructions live in `.codex/agents/`.
- Give specialists bounded assignments and acceptance criteria. Serialize overlapping writes. Follow Eiko-first review order, resolve blockers, and involve Beatrix/Freya as relevant.
- Report which agents actually ran and distinguish independent reviews from the coordinator's own checks. If custom roles cannot be loaded, use supported subagents with the corresponding instructions; if delegation is unavailable, say so.
- Zidane owns user updates, integration, draft PRs and progress tracking. Do not merge or deploy without authorization. This configuration does not create always-running bots or override higher-priority runtime permissions.
- See [team workflow](docs/development/agent-team.md) for invocation, handoffs and runtime limits.

## Subagent names

- Name every subagent after a Final Fantasy IX character, including temporary delegated agents and reusable custom agents. Use the lowercase character name as the agent identifier and configuration filename; describe its job separately.
- Preserve established character assignments: Zidane (coordination), Vivi (implementation), Eiko (QA), Beatrix (code review), Freya (privacy), and Moguo (plan/status tracking). Choose an unused Final Fantasy IX character for a new role.

## Codex privacy rules

- Codex never runs `env`, `printenv`, `set`, `export -p`, `declare -x`, or anything else that prints environment variables (including reading `/proc/*/environ`). It also never runs `gh auth token`, `gh auth status --show-token` or `git config` commands that read or set `http.*.extraheader`, and never reads credential files such as `~/.git-credentials`, `~/.config/gh/hosts.yml`, `~/.netrc`, `~/.npmrc`, `~/.aws/credentials`, `~/.codex/auth.json` or `.env*` files.
- No media goes into Codex: no recordings, videos, audio, photos or screenshots, and no real family data. Entire's redaction never scans images.
- Entire session capture is opt-in: the `.codex/hooks.json` hooks do nothing unless `ENTIRE_CAPTURE=1` is set and `entire` is installed. When capture is on, Entire records the Codex session transcript, including shell commands and their output; the PostToolUse `apply_patch` matcher only limits which tool calls fire that hook and does not filter the transcript. Redaction is the only filter, so keep secrets out of the session entirely. `.entire/settings.json` keeps session push off, PII redaction on (email, phone, address), image externalizing off and telemetry off; shared token rules live in `.entire/redactors/`.
- Real names: never commit them. To redact names, put rules only in a rule pack in the gitignored `.entire/redactors/local/` (for example `.entire/redactors/local/names.yaml` with a rule whose regex is `(?i)\bAlex Example\b`, using a placeholder like that in shared examples). Do not set `redaction` or `strategy_options` in `.entire/settings.local.json`: the capture hook refuses to run when it finds either key there.
- Never push Entire data: `refs/entire/*` refs or any `entire/*` branch, including Entire's shadow branches `entire/<commit>-<hash>` (for example `entire/abc1234-e3b0c4`), which hold unredacted snapshots. What each layer covers: `strategy_options.push_sessions: false` stops Entire from pushing sessions. The versioned pre-push hook (enable per clone with `git config core.hooksPath scripts/git-hooks`) blocks pushing those refs and branches from that clone only, then runs `.git/hooks/pre-push` if one exists; Entire's other git hooks (such as `prepare-commit-msg`, `commit-msg`, `post-commit`) do not run while `core.hooksPath` is set, so commit-linked checkpoints stop in that clone. The `Entire guard` pull_request job fails a PR whose head branch starts with `entire/` or whose commits add Entire session files, but it cannot see other refs. The scheduled, manual and push-to-master `Entire guard` job fails when origin has any `refs/entire/*` ref or `entire/*` branch; it detects a push after the fact and does not prevent it. Nothing server-side blocks such a push today.

## UI/UX work

- Start with [`docs/design/README.md`](docs/design/README.md) before changing or documenting user-facing screens.
- Follow [`docs/design/product-requirements.md`](docs/design/product-requirements.md) for behavior and copy, and [`docs/design/design-language.md`](docs/design/design-language.md) for the selected Watercolor Garden visual direction.
- Use [`docs/design/design-tokens.json`](docs/design/design-tokens.json) with its source labels. Watercolor Garden palette and fonts are applied in the Expo app; the legacy browser prototype still uses earlier values.
- Reuse the design assets listed in the archive. Preserve their context and source links rather than creating duplicate copies.
- Keep the browser prototype and UX-reference asset paths intact unless their code references are updated at the same time. Treat them as earlier flow explorations, not the selected visual spec.
