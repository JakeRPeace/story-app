This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Family Story UI/UX references

Before changing user-facing screens, read [`../../docs/design/README.md`](../../docs/design/README.md), [`../../docs/design/product-requirements.md`](../../docs/design/product-requirements.md), and [`../../docs/design/design-language.md`](../../docs/design/design-language.md). Use [`../../docs/design/design-tokens.json`](../../docs/design/design-tokens.json) with its source labels, and check the design archive for available assets before creating new ones.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. Before writing code touching an Expo, EAS, or React Native API:

1. Read the major version of `expo` in `package.json`.
2. Fetch `https://docs.expo.dev/versions/v<major>.0.0/` or `https://docs.expo.dev/llms.txt` and follow links to the exact page rather than answering from memory.

## Commands & workflow

- Run project CLIs via `pnpm exec` (use `pnpm exec expo install <pkg>` for SDK-compatible packages) and one-off CLIs such as EAS via `pnpm dlx eas-cli <command>` instead of bare `eas`.
- Run `pnpm lint` and `pnpm exec tsc --noEmit` before declaring any task done.
- `pnpm run test:sweep` auto-discovers `scripts/test-*.{mjs,cjs}` via [`scripts/run-test-sweep.mjs`](scripts/run-test-sweep.mjs) (do not register tests in `package.json`; use `--list` or `--exclude` / `SWEEP_EXCLUDE` for local runs).
- Expo Go only includes bundled native modules; after adding a library with native code, use a development build (`pnpm exec expo run:ios` / `run:android`, or `pnpm dlx eas-cli build --profile development`).
- Prefer recommended Expo modules over third-party libraries, and check available skills before adding dependencies.

## testIDs & E2E row mapping

Enforced by `local/testid-conventions` in [`eslint.config.js`](eslint.config.js) (`pnpm lint`) and `pnpm run check:row-mapping` ([`e2e/scripts/check-row-mapping.mjs`](e2e/scripts/check-row-mapping.mjs)); when distinct IDs sanitize to the same value, append a stable hash to disambiguate, and keep existing ID contracts in `e2e/helpers/readers-selectors.ts` and `src/app/auth/callback.tsx` intact.
