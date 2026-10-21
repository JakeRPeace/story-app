# Browser prototype maintenance

The browser prototype is a self-contained interaction study in `dist/`. It
does not use a bundler or package install. The root [README](../../README.md)
covers how to launch it; this page records how its files fit together and how
to check changes.

## Files

- `dist/index.html` provides the landing page, journey controls, phone frame,
  modal, and script/style references.
- `dist/app.js` owns the prototype's in-memory state, screen rendering, and
  click/form handlers. It has no backend and all changes disappear on refresh.
- `dist/style.css` styles the landing page and simulated phone screens.
- `dist/assets/design/ux-reference.png` supplies historical imagery used in
  the prototype. Preserve this path while it is referenced by CSS.
- `server.cjs` serves `dist/` at `127.0.0.1:4173` for local preview.
- `scripts/prototype-check.cjs` evaluates the browser script in a small DOM
  harness and checks the principal journey transitions and required assets.

The prototype is an earlier flow exploration, not the selected visual spec.
For current behavior, copy, and visual direction, use the [design archive](../design/README.md).
Keep its status and historical asset links accurate when making changes.

## Editing and checking

Edit the source files in `dist/` directly. Keep the page's relative references
working so it can be opened directly as well as through the local server. To
check the main flows without installing dependencies, run from the repository
root:

```sh
node scripts/prototype-check.cjs
```

The check covers Reader and Parent journey entry points, countdown/recording
controls, simulated upload failure and retry, Story filtering, player end
states, book search, screen rendering, and asset presence. It is also run by
the `prototype` job in `.github/workflows/checks.yml`.

When adding a new screen or changing an action, update the harness alongside
the interaction and retain its browser-global checks: the script is also
evaluated in a browser-like context where `window.top` and `window.screen` are
non-configurable. The harness is not a full browser visual or accessibility
test, so inspect the prototype in a browser after layout or responsive-style
changes.
