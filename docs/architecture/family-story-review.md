# Family Story engineering review

Baseline [2e75584](https://github.com/JakeRPeace/story-app/commit/2e7558412236db8eca6be4a0d46f4714b7e374b0). The release test is a relative returning from email, recording a Story, and a Parent playing it on another device. A passing app test does not establish that the services between these steps work together.

## Ownership and risks

| Priority | Boundary | Evidence at baseline | Acceptance |
|---|---|---|---|
| P0 | Email → app | [Pages redirect](../../web/links/functions/auth/callback.ts) discarded every query. The [landing page](../../web/links/auth/callback/index.html) understood only an invitation fragment. Local Chromium reproduced an incomplete invitation for sign-in, a verification hash and an expired link. | Return a valid PKCE code to the initiating app on a deliberate tap. Keep bearer tokens out of app schemes. Give invalid sign-ins their own recovery. |
| P0 | Take → submission | [submitStory](../../apps/app/src/data/submit-story.ts) uses the draft ID as the submission ID and calls discard after publish. A new take must never reuse an upload reserved for different bytes. | Retry the same take safely. Keep bytes until the server confirms the intended destination. |
| P1 | Recorder → upload | The [hosted media gate](../../apps/app/src/data/hosted-preview.ts) rejects more than 20 segments. A recording interrupted repeatedly must remain finishable. | Stop at the supported limit and let the person finish the recording. |
| P1 | Membership → playback | [Hosted snapshots](../../apps/app/src/data/use-app-stories.ts) fetch shelves, then one story list per shelf, plus the requested playable Story. The cache key includes the Story ID. Repeated navigation can retain multiple copies of the same lists. | Bound retained snapshots, clear on identity changes, and verify removed Readers lose access. |
| P2 | First recording | [Personal story selection](../../apps/app/src/components/record/story-selection.tsx) requires a separate Continue for an optional prompt. | Provide a direct route for a prepared storyteller. Leave consent, book rights and audience review intact. |

## Keep the boundaries that protect families

- A person can be a Parent on one Bookshelf and a Reader on another. A child has no login. Treat membership as contextual. The [domain records](../../apps/app/src/domain/) describe a Story once, with shelf links controlling where it appears.
- Native media starts in the app-private draft store. The manifest owns ordered segments and recovery. A hosted upload uses the same draft identifier on retry. Keep local review independent of the remote library. Never substitute sample media for a failed hosted read.
- Supabase handles identity, membership, metadata, private storage and server-side authorization. Mux handles long streaming uploads and signed playback. Keep Cloudflare's email return page small and independent of the Expo bundle. Leave optional prompt generation outside the critical path. Actual invoices and traffic are unavailable, so there is no measured savings claim.
- At baseline, 143 files under the app source tree total 21,971 lines. Three files handling the local manifest, native store and local repository account for 3,410. Keep the crash-tested persistence protocol intact. Simplify duplicate decisions at the input and publication boundaries first.
- Preserve the web prototype as a historical reference. New tests should exercise the mobile app's exported web bundle or native build. The standalone link host needs a separate test because app router tests bypass it.

See the [runtime map](app-runtime.md), [release gates](../operations/production-readiness.md) and [TestFlight checks](../operations/testflight-and-hosted-setup.md).
