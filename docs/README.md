# Documentation index

Use this page to find the current project guidance. The repository contains both current implementation and product references, so use the authority notes below when documents cover the same topic.

## Start here

- [Repository README](../README.md) — project overview, local run instructions, and prototype/app boundaries.
- [Project plan](plan/README.md) — planning workflow, current-state links, roadmap, and verification guidance.
- [Design archive](design/README.md) — product and visual sources of truth, plus historical design assets.

## Product and design

- [MVP product requirements](design/product-requirements.md) — journeys, roles, behavior, copy, accessibility, and scope.
- [Pastoral Storybook UI design blueprint](design/design-blueprint.md) — active visual/tactile design blueprint, drift audit, unified primitives, visual plates, and screen-by-screen specs for the full UI redesign.
- [Watercolor Garden design language](design/design-language.md) — initial 2026-10-15 visual direction and required PRD copy table.
- [Design values](design/design-tokens.json) — machine-readable values and source labels for the Pastoral Storybook blueprint, initial Watercolor Garden direction, current app theme, and legacy prototype.
- [Legacy product requirements](product-requirements.md) — earlier requirements reference; check the design archive's current PRD first.

## Architecture and decisions

- [Decision register](architecture/decision-register.md) — concise index of decisions and their records.
- [Platform recommendation](architecture/platform-recommendation.md) — platform and architecture recommendation.
- [Project architecture](plan/architecture.md) — current local seams and intended hosted direction.
- [Expo app runtime map](architecture/app-runtime.md) — app startup, repository boundary, recording flow, and platform storage responsibilities.
- [Family Story engineering review](architecture/family-story-review.md) — baseline failure modes and release criteria.
- [Supabase Edge Function contracts](architecture/edge-functions.md) — endpoint callers, authorization, request shapes, and responses.
- [Decision records](decisions/) — dated records for backend choice, recording recovery, region/storage, and backend pricing.
- [Plan decisions](plan/decisions.md) — project-level decisions and assumptions.

## Operations and readiness

- [Production readiness](operations/production-readiness.md) — hosted-project gates and deployment readiness checklist.
- [Hosted Supabase, Mux & iOS TestFlight setup](operations/testflight-and-hosted-setup.md) — step-by-step operator runbook for migrations, Edge Functions, Mux PAYG long-video streaming, Cloudflare Pages deploy, Universal Links, and TestFlight.
- [Release and incident procedures](operations/release-and-incident.md) — release, rollback, and incident handling.
- [Backup and restore](operations/backup-restore.md) — backup scope and recovery steps.
- [Privacy requests](operations/privacy-requests.md) — handling access and deletion requests.
- [Supabase setup and hosted preview](../supabase/README.md) — environment setup, backend behavior, deployment, and privacy constraints.
- [Association links](../web/links/README.md) — Cloudflare Pages deployment and auth callback hosting.

## Implementation and verification

- [Implementation tracking](implementation-tracking.md) — where PR and roadmap status is recorded.
- [Roadmap](plan/roadmap.md) — work items, acceptance criteria, and item-specific checks.
- [Current state](plan/current-state.md) and [progress](plan/progress.md) — implementation inventory, merged work, blockers, and roadmap status.
- [Open questions](plan/open-questions.md) — decisions that still need product input.
- [Testing notes](testing/) — dated local, hosted, flow, and reliability evidence. Treat each report as a snapshot for its stated date and commit, not as a claim about current hosted state.
- [Family Story release readiness](testing/family-story-release.md) — repeatable synthetic TestFlight candidate workflow, manual and automated checks, and release blockers; no live results implied.
- [Supabase test guide](../supabase/tests/README.md) — database and row-level security test paths.
- [Browser prototype check](../scripts/prototype-check.cjs) — structural check for the preserved root prototype.
- [Browser prototype maintenance](development/browser-prototype.md) — file map, editing workflow, and check coverage.

## Authority and freshness

For product behavior and user-facing copy, follow the [MVP product requirements](design/product-requirements.md) and applicable decision records. For visual and tactile implementation, follow the [Pastoral Storybook UI design blueprint](design/design-blueprint.md) (evolving [design-language.md](design/design-language.md)). For hosted state, verify the live project; dated test reports and deployment notes are historical evidence only. The root browser prototype and its UX reference are earlier flow explorations, not the selected visual specification.
