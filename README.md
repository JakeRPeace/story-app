# Family Story interactive prototype

Based on `family-story-app-mvp-prd.md` and the supplied 18-screen UX reference. The PRD is treated as product context; the user's request sets the implementation scope.

Open `dist/index.html` directly, or run `node server.cjs` and open http://127.0.0.1:4173.

The three journey links explore Grandma's invitation and recording, parent playback, and new Bookshelf setup. Includes book search/manual entry, prompts, recording countdown/pause/finish/discard, review/re-record, simulated upload failure/retry, notifications, next-story/end states, Reader management, and sharing existing Stories across Bookshelves.

This is a session-only interactive UX prototype. Authentication, camera, microphone, playback, sending invitations, notifications, and upload are simulated. No real recording is captured. Refresh clears demo changes. No backend, rights-cleared catalog, durable recovery, or production authorization is implemented. The UX reference supplies the demonstration illustrations. Optional photo selection is a prototype input only.

Checks: `node --check dist/app.js` and `node prototype-check.cjs`.
