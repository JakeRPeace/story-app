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

- Codex never runs `env`, `printenv`, `set`, `export -p`, `declare -x`, or any command that prints or dumps environment variables (including reading `/proc/*/environ`).
- No media goes into Codex: no recordings, videos, audio, photos or screenshots, and no real family data.
- Entire session capture is opt-in. The `.codex/hooks.json` hooks do nothing unless `ENTIRE_CAPTURE=1` is set and `entire` is installed; PostToolUse captures only `apply_patch` file edits. `.entire/settings.json` keeps session push off, PII redaction on and telemetry off; shared redaction rules live in `.entire/redactors/`.
- Never push `refs/entire/*`. Enable the versioned pre-push guard in your own clone with `git config core.hooksPath scripts/git-hooks`; CI (`Entire guard`) fails a PR that adds Entire session data.

## UI/UX work

- Start with [`docs/design/README.md`](docs/design/README.md) before changing or documenting user-facing screens.
- Follow [`docs/design/product-requirements.md`](docs/design/product-requirements.md) for behavior and copy, and [`docs/design/design-language.md`](docs/design/design-language.md) for the selected Watercolor Garden visual direction.
- Use [`docs/design/design-tokens.json`](docs/design/design-tokens.json) with its source labels. Watercolor Garden palette and fonts are applied in the Expo app; the legacy browser prototype still uses earlier values.
- Reuse the design assets listed in the archive. Preserve their context and source links rather than creating duplicate copies.
- Keep the browser prototype and UX-reference asset paths intact unless their code references are updated at the same time. Treat them as earlier flow explorations, not the selected visual spec.
