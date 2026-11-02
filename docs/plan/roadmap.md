# Roadmap

This roadmap specifies cold-startable work. The PRD is the source of truth for product behavior and copy. Current status is in [progress](progress.md); dated choices are in [decisions](decisions.md) and the [decision register](../architecture/decision-register.md).

**2026-10-21 implementation update:** `origin/master` at `bb19274` includes
Library navigation, optional titles, guided/segmented recording (#51), synthetic
Supabase Storage preview (#54), cloud deletion code (#55), multi-Bookshelf
publication/local note editing (#59), Parent recording/setup (#61–#62), Mux
finalization/playback (#63), and preview-only invitation/story-selection screens
plus bundled Watercolor Garden SVG art (#66). PRs #64–#70 are merged; #65 and
#67–#70 are tooling/documentation/team-guidance work. Historical context below
describes the state when each spec was written; acceptance criteria remain
requirements, not proof that every criterion passed. Use [current state](current-state.md)
and the reconciliation in [progress](progress.md) for remaining work.

**Roadmap 10 update (2026-10-22):** Draft PR #71 (open) implements invitation
persistence and lifecycle (migration 0014), Reader management, and acceptance
UI. Hosted configuration, invitation-specific automated coverage, and
email/acceptance verification remain open. See [progress](progress.md).

**Roadmap 9 update (2026-10-19):** [PR #62](https://github.com/ali-peace/story-app/pull/62)
is merged. It implements Parent account and profile setup, Child/Bookshelf
creation, multi-Bookshelf Library data, and link-only Story reuse. The app
checks and SQL limitations are recorded in the
[Parent setup report](../testing/parent-setup-2026-10-17.md). Bundled avatars
are available; personal photo upload is outside this slice.

The next milestone is verified synthetic hosted publication/playback/deletion
and physical-device evidence, with recipient-flow gaps closed against item 16.
Mux finalization and signed playback are implemented by merged PR #63, but
remain default-off until hosted deployment and synthetic verification.
The current local repository remains available behind StoryRepository and
AuthProvider. Real family media remains blocked by privacy and retention gates.
Parent setup, invitations, book selection, and remaining sharing/notification
journeys are sequenced in items 9–12. Draft operations procedures for item 13
are in [production readiness](../operations/production-readiness.md); rehearsals
and approvals remain outstanding.

All app verification commands below run from apps/app. The app package scripts checked for this plan are lint, test:sweep, and check:dev-login. The repository prototype checker is at ../../scripts/prototype-check.cjs relative to apps/app; there is no apps/app/scripts/prototype-check.cjs.

## 1. Navigation — Your Library → Bookshelf → Story

### Context

The app currently opens its fixture Bookshelf at the root route. The Story Player is at src/app/story/[id].tsx and returns to the root Bookshelf. StoryRepository resolves one Bookshelf but does not list accessible Bookshelves. Make the PRD's Your Library → Bookshelf → Story hierarchy explicit, preserve the originating Bookshelf, and keep local fixtures working while the cloud service is built later.

### Exact files and modules

Existing app files:

- apps/app/src/app/_layout.tsx
- apps/app/src/app/index.tsx
- apps/app/src/app/record.tsx
- apps/app/src/app/story/[id].tsx
- apps/app/src/components/player/player-buttons.tsx
- apps/app/src/components/player/story-player.tsx
- apps/app/src/data/story-repository.ts
- apps/app/src/data/local-story-repository.ts
- apps/app/src/data/index.ts
- apps/app/src/domain/types.ts
- apps/app/src/fixtures/family.ts

New app files:

- apps/app/src/app/library.tsx for Your Library.
- apps/app/src/app/bookshelf/[id].tsx for a selected Bookshelf.

### Acceptance criteria

- The root route opens Your Library and lists only Bookshelves accessible to the signed-in person.
- A Parent sees all Stories and Reader counts on their Bookshelf. A Reader sees only their own Stories and cannot open another Reader's Story, including by direct URL.
- Selecting a Bookshelf opens that Bookshelf. Opening a Story carries the originating Bookshelf ID; Back and Up Next stay within that Bookshelf.
- Unknown Bookshelf and Story IDs show a clear unavailable state and never fall through to the default fixture Bookshelf.
- Local repository and fixture behavior continue to work. The web static export still renders allowed fixture Story routes.
- Use PRD terms and labels exactly. Do not add invitation, account, or deletion behavior whose decisions are still open.

### Behavior spec

- **Deletion, recovery, expiry, retention:** Navigation adds no deletion action. A Parent's **Remove from this Bookshelf** removes only that availability link. A Story creator can delete the whole Story with a named P-05 confirm, then restore it for 30 days from Recently Deleted in Your Library (built in PR #79, per Freya’s design); the list shows its title, days remaining, and **Restore**. Formal erasure requests through support stay a separate A-05 legal path; a Parent's request removes the Story only from their own Bookshelf, except a request about their own child appearing in it, which erases it everywhere (pending counsel; Jake, 2026-10-16). A-05's recovery window is 30 days; access is hidden immediately and the Story is restorable until the purge, the server sweep begins the purge at day 30, formal erasure requests follow the same timeline, backups expire within 30 days, and restores reapply deletion tombstones before becoming available. Ordinary local unsent drafts expire 14 days from creation; the day-7 reminder is planned (kept alongside the 3-day expiry warning, decided by Jake, 2026-10-15); recovered/restored drafts never auto-expire. Do not show drafts as submitted Stories.
- **Permissions:** Parent can view every Story on their Bookshelf, view/manage Readers, and add or remove Stories as allowed by the PRD. Reader can view and play only their own Stories on that Bookshelf and can add a Story. Role is contextual to the current Bookshelf.
- **Reader attribution:** Story cards and Player retain the recording Reader's display name as “Read by [Reader name]”. Missing/blank name uses “Read by someone special”. Do not substitute the currently signed-in person for the original Reader.
- **Offline and failure states:** Local Bookshelf navigation can render its local snapshot. Cloud playback requires internet. If media exists but playback fails, show “We couldn't play this Story right now.” / “Check your connection and try again.” / “Try Again”. If no playback source exists, show “We couldn't play this Story right now.” without connection advice or Retry; keep Back to Bookshelf available. Missing IDs show no Story details or media.
- **Exact UI copy:** “Your Library”; “Bitsy's Bookshelf”; subtitle “Stories from loved ones”; “Stories”; Parent **Readers** link button, shown only when the Readers feature flag is on (no tabs; LIB-07 (Cid, 2026-11-01; pending Jake's merge of PR A)); “Your Stories”; “Record a Story”; Player actions “Play Next Story” and “Back to Bookshelf”; final state “The End ❤️” with “Watch Again” and “Back to Bookshelf”. For unknown IDs, show “We couldn't find this Bookshelf.” or “We couldn't find this Story.” with “Back to Your Library” or “Back to Bookshelf” respectively; **Assumption (logged)**. Parent empty state “Bitsy's Bookshelf is waiting for its first Story. ❤️” / “Start with a Story of your own, or invite someone special to read to Bitsy.” / “Add Your First Story” / “Invite Someone to Read to Bitsy”. Reader empty copy is **Assumption (logged):** “A Story from you would make this Bookshelf even more special. ❤️” / “Record a Story”.

### Exact verification commands

Run from apps/app:

~~~sh
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec expo lint --max-warnings 0
pnpm exec expo export --platform web --output-dir /tmp/story-web-export
pnpm run test:sweep
node ../../scripts/prototype-check.cjs
~~~

### Gotchas

Run pnpm inside apps/app. Expo Go cannot load custom native modules; any new native module or config plugin requires a development build. Keep fixture data synthetic: no real family media or real child names.

## 2. UI pass — Watercolor Garden tokens, fonts, and screen restyle

### Context

Jake selected option A, “Watercolor Garden,” on 2026-10-15. Update the design spec and replace the PR #28 Lora/DM Sans theme with Cormorant Garamond/Lora, then restyle the app. The selected HTML and the checked-in images are visual references, not fixed screen dimensions. The PRD wins over mockup copy; in particular, use “Stories from loved ones,” not “A library from loved ones.”

References: [design-language.md](../design/design-language.md), [design-tokens.json](../design/design-tokens.json), [Watercolor Garden Bookshelf](assets/watercolor-garden/bookshelf.png) and [Record screen](assets/watercolor-garden/record.png). Source notes: [README](assets/watercolor-garden/README.md) and [SPEC](assets/watercolor-garden/SPEC.md) (use Google Fonts/Expo packages for Cormorant Garamond and Lora; do not invent a new visual direction).

### Exact files and modules

Existing docs and app files:

- docs/design/design-language.md
- docs/design/design-tokens.json
- apps/app/src/constants/theme.ts
- apps/app/src/app/_layout.tsx
- apps/app/src/components/themed-text.tsx
- apps/app/src/components/themed-view.tsx
- apps/app/src/global.css
- apps/app/src/app/index.tsx
- apps/app/src/app/record.tsx
- apps/app/src/app/story/[id].tsx
- apps/app/src/components/bookshelf/bookshelf-header.tsx, apps/app/src/components/bookshelf/empty-bookshelf.tsx, apps/app/src/components/bookshelf/recovered-recording-card.tsx, apps/app/src/components/bookshelf/story-card.tsx, apps/app/src/components/bookshelf/story-date.tsx
- apps/app/src/components/record/camera-recorder.tsx, apps/app/src/components/record/permission-gate.tsx, apps/app/src/components/record/recording-budget.ts
- apps/app/src/components/player/autoplay-intent.ts, apps/app/src/components/player/media-element.ts, apps/app/src/components/player/media-element.web.ts, apps/app/src/components/player/player-buttons.tsx, apps/app/src/components/player/story-player.tsx
- apps/app/package.json and apps/app/pnpm-lock.yaml, where font dependencies are updated.

Existing references: docs/plan/assets/watercolor-garden/bookshelf.png and docs/plan/assets/watercolor-garden/record.png.

New files: none required. If local font binaries are used instead of an Expo-compatible font package, add them under apps/app/assets/fonts/ and include their license notices; list each new asset in the PR.

### Acceptance criteria

- docs/design/design-language.md and docs/design/design-tokens.json remain the visual sources of truth (Ali already matched Watercolor Garden); do not invent a new direction.
- docs/design/design-language.md records the dated Watercolor Garden decision, source files, palette, typography, shapes, copy rules, and both reference images.
- Replace DM Sans UI/body type with Lora and use Cormorant Garamond for display/headings. Update the font loader, token names, themed text roles, web fallback, package manifest, and lockfile consistently.
- Move semantic color tokens from PR #28 to the option A cream-paper, sage, blush, butter, and berry palette from design-tokens.json. Keep text/control colors contrast-safe; watercolor washes stay decorative.
- **Light-only first:** ship the light Watercolor Garden theme only (no dark palette in this pass); keep `userInterfaceStyle: light`.
- **Contrast validation:** body/UI text meets WCAG 2.2 AA (4.5:1 normal text; 3:1 large text and UI components) against paper/card surfaces; record any adjusted token values in the PR.
- Restyle Bookshelf, recording, draft review, permission, recovery, and Player surfaces consistently without changing their behavior or losing portrait/landscape support.
- Use only original decorative flowers, leaves, vines, and abstract scenes. Do not reproduce protected book art, Beatrix Potter characters, or sample names from the mockup.
- Keep the Reader record-first empty state, the Parent empty Bookshelf state, all error states, and Player actions readable and operable with system text scaling.

### Behavior spec

- **Deletion, recovery, expiry, retention:** Styling does not alter data lifecycle. Preserve A-05 deletion semantics and A-06 local retention: ordinary unsent drafts expire after 14 days, day-7 reminder is planned (kept with the 3-day warning, decided by Jake, 2026-10-15), recovered/restored drafts never auto-expire, and a failed visual/media render never deletes a draft. Keep destructive actions clearly named and distinct: “Remove from Bookshelf” versus “Delete Story”.
- **Permissions:** Visual restyling must not reveal Parent-only Readers controls to a Reader or other Readers' Stories. Parent and Reader actions remain contextual to the current Bookshelf.
- **Reader attribution:** Keep “Read by [Reader name]” visible on cards and in the Player. Missing attribution uses “Read by someone special”; avatars are decorative when adjacent copy names the Reader.
- **Offline and failure states:** Use PRD error copy and retain Retry actions; no style state may imply offline playback or successful save when storage/media failed. Keep an error card readable over the Player surface.
- **Exact UI copy:** Preserve PRD strings “Bitsy's Bookshelf”, “Stories from loved ones”, “Bitsy's Bookshelf is waiting for its first Story. ❤️”, “Add Your First Story”, “Record a Story”, “Your Story is still here.”, “Your Story is safe. ❤️”, “Try Again”, “Up Next”, “The End ❤️”, and “We couldn't play this Story right now.”. Reader empty copy is **Assumption (logged):** “A Story from you would make this Bookshelf even more special. ❤️” with “Record a Story”. Fallback badges “Book” and “Personal Story” are **Assumption (logged)**. The mockup line “A library from loved ones” is not used.
- **Visual/accessibility assumption:** **Assumption (logged):** light-only v1, WCAG 2.2 AA contrast (4.5:1 normal text and 3:1 large text/UI), platform font scaling, 44pt touch targets, and one scrollable column in landscape.

### Exact verification commands

Run from apps/app:

~~~sh
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec expo lint --max-warnings 0
pnpm exec expo export --platform web --output-dir /tmp/story-web-export
pnpm run test:sweep
node ../../scripts/prototype-check.cjs
~~~

### Gotchas

Run pnpm inside apps/app. This is visual work; if an implementation adds a custom native module, Expo Go cannot load it and a development build is required. Do not use real family media or real child names. Never edit dist/.

## 2b. App icon and splash (Jake option 1)

### Context

On 2026-10-15 Jake picked icon option 1 (book with blossoms) from the Codex v1 reference. Replace the current Expo/app icon, splash, and favicon treatment with that mark. Do not invent a new mark.

Reference asset: [docs/plan/assets/v1.png](assets/v1.png). Decision: [decisions.md](decisions.md).

### Exact files and modules

- apps/app/app.json (icon, splash, adaptive icon, web favicon paths)
- apps/app/assets/ brand/icon assets used by Expo
- docs/plan/assets/v1.png (source reference; keep in docs)

### Acceptance criteria

- App icon, Android adaptive icon, splash image/background, and web favicon use Jake's option 1 (book with blossoms) derived from `docs/plan/assets/v1.png`.
- Splash background stays on the Watercolor Garden paper/cream family; no Expo-blue leftover.
- Icon reads clearly at small sizes; no real faces, child photos, or protected characters.
- Light-only branding for this pass (matches Roadmap 2).
- Verification: `pnpm exec expo export --platform web` from apps/app still succeeds; visual check of generated icon/splash outputs in the PR.

### Gotchas

Do not commit secrets in EAS profiles. Keep synthetic branding only. Coordinate with Roadmap 2 so splash colors match the restyled paper tokens when both land.

## 3. Draft status and review playback

### Context

**Status: Done via [PR #39](https://github.com/ali-peace/story-app/pull/39) (merged 2026-10-15).** Draft review playback and an optional listener note shipped. Submitted Stories remain resolved through StoryRepository; unfinished and recovered recordings stay in the local manifest and RecordingRepository. Listener notes are in product; see the PRD requirement citing #39.

### Exact files and modules

Existing app files:

- apps/app/src/app/index.tsx
- apps/app/src/app/record.tsx
- apps/app/src/app/story/[id].tsx
- apps/app/src/components/bookshelf/recovered-recording-card.tsx
- apps/app/src/components/player/story-player.tsx
- apps/app/src/components/player/media-element.ts
- apps/app/src/components/player/media-element.web.ts
- apps/app/src/data/index.ts
- apps/app/src/data/story-repository.ts
- apps/app/src/data/recording-repository.ts
- apps/app/src/data/local-story-repository.ts
- apps/app/src/data/local-manifest-core.ts
- apps/app/src/data/local-store.ts
- apps/app/src/domain/types.ts

New app file: apps/app/src/app/draft.tsx. Use a query parameter for the local draft ID so web static export does not need to pre-render user-created draft IDs.

### Acceptance criteria

- The UI distinguishes an ordinary draft, a recovered recording, and a submitted Story. Drafts never appear in the submitted Story list or resolve through the Story route.
- A draft with local media can play for review on native and web through the existing media boundary. The draft route returns to the same Bookshelf and never changes the Reader attribution.
- Finish, Record Again, and Discard are explicit. Playback errors preserve draft records and files. Missing or unplayable media cannot be mistaken for a submitted Story.
- An unknown Reader stays unassigned until “Choose Reader”; only the assigned/original Reader can add that recovered recording. A Parent cannot change the original Reader attribution by opening the review route.
- Existing manifest backups, tombstones, protection flags, and expiry cleanup remain effective.
- Sample clip and UI tests use bundled synthetic media only.
- Optional listener note (max 280 characters) may be added at draft review and shown when watching; empty notes are omitted. See PRD and #39.

### Behavior spec

- **Deletion, recovery, expiry, retention:** A Reader can discard only their own draft; the current confirmation is “Discard this Story?” with “Cancel” and “Discard”. Discard deletes only the draft's accounted media after the tombstone is written. On tombstone failure, keep the file and show an error. Ordinary unsent drafts expire after 14 days from creation and get a reminder from day 7 and a 3-day expiry warning (both decided by Jake, 2026-10-15); restored/recovered drafts never auto-expire. An active recording is not promised after force-quit until segment storage exists. A-05's 30-day account/Story erasure rules apply when cloud data is introduced; local discard is not global deletion.
- **Permissions:** A Reader reviews/adds only their own draft. A Parent may view submitted Stories according to the PRD but does not gain the Reader's local unfinished draft. Recovered media can be assigned only to an active Reader relationship on that Bookshelf; only the assigned Reader can add it.
- **Reader attribution:** Keep the original readerId from the manifest. If recovery has no trustworthy Reader ID, show “Choose Reader” and do not substitute the signed-in person automatically. Submitted cards retain “Read by [Reader name]” or “Read by someone special”.
- **Offline and failure states:** Local draft playback works without network when the file is present. Missing, corrupt, or playback-failed media remains a draft and is never swept as if it were an ordinary orphan. Use “Your Story is still here.” and “Your Story is saved on this phone.” where applicable. For an unplayable item, use “We couldn't play this Story right now.” and “Try Again” only when there is something to retry.
- **Exact UI copy:** “Record a Story”; “Stories can be up to 30 minutes.”; “Your Story is saved on this phone.”; “Your Story is still here.”; “Finish”; “Record Again”; “Discard this Story?” / “Cancel” / “Discard”; PRD re-record confirmation “Record again?” / “Your last take is kept until you save a new one.” / “Cancel” / “Record Again”, then “Keep last take” while the new take is set up (the last take is kept until a new one is saved; decided by Cid, 2026-10-28, under Jake's delegation "You make those calls" at 10:02 AM ET as relayed by Cid; pending Jake's merge of PR #78); recovery actions “Choose Reader”, “Add”, and “Discard”. A broken save shows “We couldn't save your Story yet.”; a pending marker that failed to write shows “This take isn't saved yet. If you leave, it may be lost.”

### Exact verification commands

Run from apps/app:

~~~sh
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec expo lint --max-warnings 0
pnpm exec expo export --platform web --output-dir /tmp/story-web-export
pnpm run test:sweep
node ../../scripts/prototype-check.cjs
~~~

### Gotchas

Run pnpm inside apps/app. Expo Go cannot load custom native media modules; use a development build if one is added. Do not let the submitted Story route resolve a draft. Keep all names and media synthetic; no real family media or real child names.

## 4. Supabase + Mux free-tier milestone

### Context

Jake decided (Jake, 2026-10-15, relayed by Zidane) that this is the next milestone after navigation, UI, and draft status/review playback work. Use Supabase for email magic-link Auth and relational data, and Mux for video. Keep the local StoryRepository and AuthProvider implementations available behind their seams. This replaces local-only as the next step; local providers remain the default outside the synthetic Supabase/Mux preview, whose code is merged on master; hosted rollout is not verified (see [current state](current-state.md)). **Ordering superseded (Jake, 2026-10-28, relayed by Cid; okayed by Jake on #76 in Project Storytime, 2026-10-28 9:00 AM ET):** the early plan to finish UI work before Supabase is superseded; Supabase and Mux work started on 2026-10-15.

The [pricing comparison](../decisions/backend-pricing.md) gives these constraints:

| Service | Free-tier figures and gotchas |
|---|---|
| Supabase Free | $0; 50,000 MAU; 500 MB database; 1 GB file storage; 5 GB egress; at most 2 active projects; pauses after 1 week of inactivity. Keep video out of Supabase Storage. |
| Mux Free | Up to 10 stored assets; 100,000 delivery minutes each month; basic input encoding free; player shows Mux branding. |
| Mux PAYG comparison | $20 monthly usage credit; 720p storage $0.0024 per minute/month for the first 50,000 stored minutes; delivery after 100,000 free minutes is $0.0008/minute for the first 500,000. A 50-video/250-minute pilot is estimated at $0.60 storage, covered by the credit, but exceeds the 10-asset Free-plan cap and requires PAYG/card. |
| Supabase production gotcha | Custom SMTP provider cost is not included; production magic links need a configured email sender. Supabase Pro starts at $25/month and is outside the free-tier milestone. |

**Deferred (Jake, 2026-10-15):** Keep the initial Mux proof within 10 stored assets; revisit paid (PAYG) usage when testing nears the 10-video limit. Check that Supabase Free can meet the required backup/restore and retention controls; the pricing note does not establish that it can. A free plan that cannot satisfy A-05/A-08 is not approved for real family media.

### Prerequisites

- Freya's privacy sign-off on cloud family media, and written processor terms for Supabase, Mux, and the email provider. Confirm region, subprocessors, per-asset deletion/backups, and deletion windows in writing.
- A-08: Jake approved US-only invite beta with A-05 retention rules, gated on Freya and counsel sign-off. Mux's 10-asset free cap is fine for testing; paid usage is deferred until testing nears 10 videos (Jake, 2026-10-15). Counsel items remain for counsel.
- Counsel must confirm COPPA applicability, the verifiable-consent method and notice, consent withdrawal, and associated erasure behavior. The A-08 proposal is a gate, not approval to collect real data or ship the consent flow.
- Compare free-tier limits with expected pilot size before creating real accounts. Use synthetic data and no more than 10 Mux stored assets for the first proof.
- Keep Supabase URL and client publishable key in managed environment configuration; keep Mux API, signing, service-role, and webhook secrets only in server-function environment secrets. Never commit keys.
- Verify the app's local recording privacy gates before holding real family media on-device, including iOS iCloud backup exclusion.
- Preserve A-06 reliability: local media stays until server finalization, retries reuse the submission ID, and no background-completion promise appears.

### Exact files and modules

Existing app files:

- apps/app/src/auth/auth-provider.tsx and apps/app/src/auth/types.ts
- apps/app/src/data/index.ts
- apps/app/src/data/story-repository.ts and apps/app/src/data/local-story-repository.ts
- apps/app/src/data/recording-repository.ts and apps/app/src/data/local-store.ts
- apps/app/src/domain/types.ts
- apps/app/src/app/_layout.tsx and apps/app/app.json
- apps/app/src/app/index.tsx, apps/app/src/app/record.tsx, apps/app/src/app/story/[id].tsx
- apps/app/src/components/player/media-element.ts and apps/app/src/components/player/media-element.web.ts
- apps/app/package.json and apps/app/pnpm-lock.yaml

New app files:

- apps/app/src/auth/supabase-auth-provider.tsx
- apps/app/src/data/supabase-client.ts
- apps/app/src/data/supabase-story-repository.ts
- apps/app/src/media/mux-upload.ts

New backend files at the repository root:

- supabase/config.toml
- supabase/migrations/202610150001_family_story.sql
- supabase/functions/_shared/authorization.ts
- supabase/functions/create-mux-upload/index.ts
- supabase/functions/mux-webhook/index.ts
- supabase/functions/create-playback-token/index.ts
- supabase/functions/delete-story/index.ts and the 30-day purge sweep (Jake, 2026-10-16; in progress in PR #55). Build and test with synthetic data; real family data still waits for the A-05/A-08 legal gate.
- supabase/seed.sql with synthetic Parent, Reader, Bookshelf, membership, Book, and Story records.
- supabase/tests/rls/ with the synthetic-account access matrix below.
- apps/app/.env.example with placeholders only, plus a documented gitignored local secrets file.

### Local development and migration procedure

1. Pin and document the Supabase CLI and Docker prerequisites. Start local services with `supabase start`; reset with `supabase db reset` to apply migrations and reload only synthetic fixtures from seed.sql.
2. Serve Edge Functions against local Supabase. Keep the Mux test token, webhook secret, and service-role key in an ignored local secrets file or Supabase function secrets. Commit only an .env.example with variable names and placeholders. The app receives only the local/public Supabase URL and publishable key.
3. Include a repeatable RLS test matrix for Parent access to owned Bookshelves, Reader access to own Stories, denial of another Reader's Story by list/ID/playback token, removed Reader denial, multi-Bookshelf availability without media duplication, and deletion tombstone behavior. Replay Mux webhooks to verify idempotency.
4. Document local reset and data disposal, development deployment and function deployment, and environment promotion. Production migrations use forward fixes; rollback instructions identify the verified backup restore and corrective-migration path. Never use synthetic reset commands against a real family-data project.

### Milestone steps and acceptance criteria

1. **Supabase AuthProvider.** Make the AuthProvider contract asynchronous; implement magic-link sign-in and session restore on web and native. Add the Supabase provider behind the existing seam and keep the development/local provider available for synthetic local mode. Auth claims resolve a user identity; Bookshelf roles remain contextual memberships, not a permanent global role. Deep links return to the app safely. Never put a service-role or Mux key in the client.
   - Acceptance: sign-in link request, requesting-client callback, expired link, wrong-client link, different signed-in account, rejected redirect, sign-out, and session restore work with synthetic accounts on web and development builds. The AuthProvider exposes loading, signed-in, and signed-out states. Only allow-listed redirect URLs are accepted; unsafe return paths go to Your Library. These edge rules are **Assumption (logged)**. Production auth copy matches the exact strings below.
2. **SupabaseStoryRepository.** Make StoryRepository asynchronous and implement an adapter for Bookshelves, Stories, Reader relationships, and Story-to-Bookshelf availability. Keep the local adapter selectable. Use Postgres row-level security and server checks; do not trust client-only filtering.
   - Acceptance: Parent sees all Stories and Reader counts for their Bookshelf; Reader sees only their own Stories; a Reader cannot retrieve another Reader's Story by ID or playback token; one Story can be linked to multiple Bookshelves without duplicating media; unknown IDs return unavailable. Cloud errors never silently fall back to local fixtures (**Assumption (logged)**).
3. **Mux direct upload and playback.** A server function creates one direct-upload session per submission ID; the client uploads directly to Mux using the returned short-lived URL. Webhook finalization is idempotent, verifies expected media/checksum state, links one Story to its Bookshelf, and emits at most one Parent notification event. Playback authorization checks membership and returns a short-lived signed token. Delete the Mux asset and derived renditions only through the A-05 deletion path after its gate clears.
   - Acceptance: Book Reading and Personal Story type, book/title/author/prompt fields, original Reader attribution, and selected recipient Bookshelf survive review, submission, card display, and authorized playback. Retry and webhook replay create exactly one Story and one in-app Parent notification; failed uploads retain the local file and offer Try Again. The 7-day incomplete-session expiry is a cloud milestone target, not current behavior. Authorized URLs expire quickly; no public permanent URL, Mux Data SDK, title/name analytics, or duplicate asset is exposed.
4. **Web playback.** Use the existing Story Player and web media boundary with authorized Mux playback, no recording on web. Support the signed-in person's allowed Bookshelves and Stories only.
   - Acceptance: web magic-link sign-in returns safely to an allow-listed route, Parent/Reader access checks match mobile, and HLS playback has keyboard-operable controls. Browser/version and playback-format acceptance is **blocked until A-07 selects a support matrix**; earlier Safari/browser checks are observations only, not a support promise. An expired token can be retried without exposing a permanent asset URL.

### Acceptance criteria for the milestone

- Supabase owns Auth and relational metadata; Mux owns private media. The local repository and AuthProvider remain selectable behind their seams.
- All Parent/Reader membership checks are enforced server-side with row-level security and function-level checks.
- The notification event appears in the in-app notification center, can be marked read, and opens the submitted Story when tapped (in-app only decided by Jake, 2026-10-15; mark-read and tap-through per PRD §12). **Deferred from MVP, not built (DRIFT-13) (Jake, 2026-10-31, as relayed by Cid; pending Jake's merge of PR A).**
- Client code contains no provider secret. All keys are injected from environment configuration and absent from Git.
- Each upload is retry-safe and idempotent, uses private short-lived URLs, retains the local copy until finalization, and does not promise background completion.
- A-05 deletion, A-06 recovery, and A-08 retention/backup rules are implemented only after their sign-off gates; backup restore reapplies tombstones before data is served. No real-data implementation or use begins until consent and withdrawal behavior is approved by counsel and reflected in the product flow.
- Synthetic accounts and sample media only; no real family media or real child names during the proof.

### Behavior spec

- **Deletion, recovery, expiry, retention:** Follow A-05 and P-05 (Jake, 2026-10-16): a Story creator's delete hides the Story immediately and can be restored for 30 days; the server sweep then purges rows, the Storage prefix, and Mux assets by passthrough. Recently Deleted is built in PR #79, per Freya’s design: Your Library lists whole-Story creator deletions with title, days remaining, and **Restore**. A Story whose last Bookshelf link is removed follows the same hosted purge timeline, but is not listed in Recently Deleted; the removing Parent can restore that link from the Story page during the window. Formal erasure requests follow the same timeline (for a Parent's request: only their own Bookshelf link is removed unless it concerns their own child appearing in the Story, which erases everywhere without creator restore; the child exception is pending counsel); keep encrypted daily database backups no more than 30 days and reapply tombstones before a restore serves data. Reader account deletion preserves attribution unless the Reader chooses “Also delete my Stories” or requests formal erasure; Parent account deletion removes that Parent's Library, Bookshelves, child data, and their Bookshelf links; Stories still linked to other Bookshelves stay there, and Stories left with no links enter the 30-day purge. Only the Story creator can delete a Story everywhere. Mux is the only cloud media copy; delete the local copy only after checksum-confirmed server finalization, then remove the asset, renditions, and thumbnails through the A-05 path. No offline copies persist beyond next sync. The 7-day incomplete server/vendor upload expiry and 14-day ordinary local draft expiry with day-7 reminder and 3-day warning (decided by Jake, 2026-10-15) are roadmap targets, not current cloud behavior. Recovered/restored drafts never auto-expire. Vendor deletion windows must be confirmed before real family media.
- **Permissions:** Parent can see all Stories on owned Bookshelves, manage Readers, share an existing Story among their Bookshelves, and remove a Story from their own Bookshelf (never affecting other families). Only the owning Reader can delete a Story everywhere (Jake, 2026-10-16). Reader sees and plays only their own Stories on each active Reader Bookshelf and can add a Story there. Removal blocks that Reader from past Stories as well as new ones; re-invitation restores access to their own past Stories on that Bookshelf (decided by Jake, 2026-10-15). The child has no account. RLS and server functions enforce these rules, including direct Story URLs and playback-token issuance.
- **Reader attribution:** Store a stable readerId and a display-name snapshot on each submitted Story so A-05 attribution survives account deletion; **Assumption (logged)** as the implementation mechanism. A Reader account deletion preserves existing attribution by name where available. Use “Read by [Reader name]”; if unavailable, “Read by someone special”. Never replace the original Reader with the Parent, current account, or recovery operator.
- **Offline and failure states:** Upload and playback require internet. Offline upload leaves the local draft intact; retry uses the same submission ID and may create a fresh session if Mux's 7-day session expired. On relaunch, resume an unfinished upload once when the Reader opens the app on a working network; if it fails, show Try Again. Background transfer continues only where the OS allows; keep the app open and make no “You can close the app” promise. Playback failure does not delete or unlink a Story. Do not auto-fallback to fixtures on network or authorization errors.
- **Exact PRD copy:** Welcome actions “Create an Account” and “Log In”; upload progress “Adding your Story — [progress]%”; failure “Your Story is safe. ❤️” / “We couldn't finish adding it to Bitsy's Bookshelf. We'll need to try again.” / “Try Again”; success “Your Story is on Bitsy's Bookshelf! ❤️” / “Bitsy can watch it whenever she wants.” / “Done”; playback failure “We couldn't play this Story right now.” / “Check your connection and try again.” / “Try Again”; Parent notification body “Grandma just added a new Story to Bitsy's Bookshelf!” with the Story title. The upload progress, failure, and success screens and the Parent notification are **deferred from MVP** (DRIFT-08, DRIFT-13) (Jake, 2026-10-31, as relayed by Cid; pending Jake's merge of PR A); as built, a failure shows “Your Story is still here. Please try again.” on the review screen and success opens the Story Player (PRD §9.15). Multi-pick (P-09) copy: failure “We couldn't finish adding it to your Bookshelves.”, success “Your Story is on [N] Bookshelves! ❤️”; one notification per distinct owning Parent (**Assumption (logged)**). Use the PRD's child-specific copy with synthetic names in test data.
- **Assumption (logged): Cloud Auth and web session.** Use the same Supabase account on mobile and web; the magic-link callback establishes a session on the requesting client and returns only to an allow-listed route. A link opened on another client is rejected with a request-new-link path; require confirmation before replacing another signed-in account. Use field “Email address”; action “Send sign-in link”; success “Check your email for a sign-in link.”; expired link “This sign-in link has expired. Request a new one.” with “Send a new link”; send error “We couldn't send your sign-in link. Try again.” with “Try Again”; unavailable Bookshelf “This Bookshelf isn't available to your account.” with “Back to Your Library”; offline Library load “We couldn't load Your Library. Check your connection and try again.” with “Try Again”.
- **Invitation behavior:** email-only invitations with seven-day expiry (decided by Jake, 2026-10-15). Token handling is **Assumption (logged)**: Resend replaces the pending token; cancellation invalidates it. Acceptance must use the invited email account, matched case-insensitively; never infer identity across distinct addresses. Existing PRD duplicate, pending, expired, declined, cancel, and corrected-invite states remain required.
- **Parent notification (in-app only decided by Jake, 2026-10-15):** Deliver one in-app notification per successfully finalized Story. It names the Reader, child, and Story title when known; mark-read is available; tap-through opens the Story. No push or email notification in MVP. **Deferred from MVP, not built (DRIFT-13)** (Jake, 2026-10-31, as relayed by Cid; pending Jake's merge of PR A); this is the target once notifications are built.

### Exact verification commands

Run from apps/app:

~~~sh
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec expo lint --max-warnings 0
pnpm exec expo export --platform web --output-dir /tmp/story-web-export
pnpm run test:sweep
pnpm run check:dev-login
node ../../scripts/prototype-check.cjs
~~~

Also verify Supabase RLS/function behavior with synthetic Parent and Reader accounts and run the camera/upload path on development builds for physical iOS and Android. Use at most 10 stored Mux assets under the Free plan.

### Gotchas

Run pnpm inside apps/app. Supabase Free pauses after one week idle; Mux Free caps storage at 10 assets. Expo Go cannot load custom native modules, so native camera or secure-storage changes need a development build. Keep Mux/service-role secrets server-side, never in Git or a client bundle. No real family media or real child names before Freya's sign-off and all A-05/A-08 gates.

## 5. Exclude saved iOS recordings from iCloud backup

### Context

Local recordings live in app-managed storage. Android backup is disabled, but saved iOS recordings do not yet have a verified iCloud exclusion. This is a privacy gate before real family recordings are used on iOS and before a cloud upload flow retains its local safety copy there.

### Exact files and modules

Existing app files:

- apps/app/app.json
- apps/app/src/data/local-store.ts
- apps/app/src/data/local-story-repository.ts
- apps/app/package.json and apps/app/pnpm-lock.yaml if an SDK-compatible config dependency is needed
- docs/testing/recording-recovery-spike.md for physical-device evidence

New app file: apps/app/plugins/withExcludeStoriesFromICloudBackup.js for a config plugin that applies the backup exclusion to saved Story media. If the project adopts a remote build profile, add apps/app/eas.json as a new file; do not commit credentials there.

### Acceptance criteria

- The native configuration excludes saved Story media from iCloud backup without changing the backup behavior of unrelated app data unintentionally.
- The exclusion is applied to existing and newly written media after app updates and store migrations.
- A development build verifies the file-level exclusion on a physical iPhone. Record model, OS, build/configuration, steps, and result in the recording recovery checklist.
- The iOS real-family-media gate remains until the evidence is complete. Synthetic recordings are used for verification.

### Behavior spec

- **Deletion, recovery, expiry, retention:** Exclusion does not delete or expire media. Preserve the existing manifest and recovery safeguards: ordinary drafts expire after 14 days, recovered/restored drafts do not auto-expire, and explicit discard deletes only accounted media after a tombstone is written. A-05 cloud deletion/backups remain separate and are not implemented by iCloud exclusion.
- **Permissions:** No role behavior changes. A Reader owns their local unfinished recording; the Parent sees only submitted Stories allowed by the current Bookshelf rules.
- **Reader attribution:** Preserve the Reader ID in the draft manifest through app restart and store update. Never relabel a recovered clip as belonging to the account that happened to open the app.
- **Offline and failure states:** The exclusion must work offline and must not block record/review. If app-managed storage fails, preserve the pending take and show “This take isn't saved yet. If you leave, it may be lost.” If the iCloud exclusion cannot be applied or verified, do not claim it is excluded; fail validation and keep the real-family-media gate closed.
- **Exact UI copy:** Keep “Your Story is saved on this phone.” after durable save; “Your Story is still here.” after a recoverable interruption; “This take isn't saved yet. If you leave, it may be lost.” when pending marker persistence fails; “Try saving again” and “Discard” for the pending-take recovery actions. Do not claim that iCloud exclusion is user-visible or that a cloud upload completed.

### Exact verification commands

Run from apps/app:

~~~sh
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec expo lint --max-warnings 0
pnpm exec expo export --platform web --output-dir /tmp/story-web-export
pnpm run test:sweep
node ../../scripts/prototype-check.cjs
pnpm exec expo run:ios
~~~

Run the iOS command on macOS with Xcode, then verify the backup exclusion on a physical iPhone built as a development build. Expo Go cannot load the custom config plugin. For Android device parity, also run pnpm exec expo run:android on a configured development build.

### Gotchas

Run pnpm inside apps/app. This changes native configuration; Expo Go cannot verify it. A development build and physical iPhone are required. No real family media or real child names until the exclusion has been verified.

## 6. Segment recording and checksums

### Context

The recorder currently saves one camera take as a pending take and then moves it to app-managed storage. The manifest stores one media path and no checksum. It requests 10 Mbps at 720p; plan around 75 MB/min of video and a 2.51 GB 30-minute file guard until physical-device output is measured (**Assumption (logged)**). A-06 proposes roughly 10-second durable segments; the selected working values are an assumption until device evidence and review.

### Exact files and modules

Existing app files:

- apps/app/src/components/record/camera-recorder.tsx
- apps/app/src/components/record/recording-budget.ts
- apps/app/src/data/recording-repository.ts
- apps/app/src/data/local-story-repository.ts
- apps/app/src/data/local-manifest-core.ts
- apps/app/src/data/local-store.ts
- apps/app/src/data/sweep-policy.ts
- apps/app/src/components/bookshelf/recovered-recording-card.tsx
- apps/app/src/components/player/story-player.tsx
- apps/app/src/components/player/media-element.ts and apps/app/src/components/player/media-element.web.ts
- apps/app/package.json and apps/app/pnpm-lock.yaml if a streaming hash dependency is selected
- docs/testing/recording-recovery-spike.md for device results

New file: apps/app/src/data/manifest-migrations.ts only if the old manifest cannot be migrated safely within local-manifest-core.ts. Each new file must be named in the PR.

### Acceptance criteria

- Record durable segments and associate each with one draft, Bookshelf, and original Reader. Record the selected segment duration in docs/plan/decisions.md before implementation.
- Persist SHA-256 for each durable media segment. Verify checksums before playback, continuation, or upload. Do not load a full long recording into memory just to hash it.
- Migrate the current manifest without losing valid drafts, backups, protected clips, tombstones, or .tmp promotion behavior.
- A checksum mismatch quarantines only the affected segment. If other verified segments remain playable, offer that partial Story for review with “Part of this Story couldn't be saved.” If no segment is playable, show “This recording couldn't be saved. Please record again.” and remove only that draft's accounted media after writing its tombstone. Never sweep healthy or unaccounted media because another segment failed. These A-06 outcomes are **Assumption (logged)** until physical-device validation.
- Before capture, show a three-second countdown. During one Story, Pause resumes the same take, Switch camera changes the active camera, and the recording indicator and elapsed timer stay visible.
- Stop opens “Finish your Story?” with “Keep Recording” and “Finish Story”. Leaving during capture first shows “You're still recording” with “Keep Recording” and “Leave Recording”; Leave Recording then requires a second “Discard this Story?” confirmation before removing the in-progress take.
- Support recording started in both portrait and landscape. Lock the device orientation at the starting orientation for one take and restore normal orientation when capture ends (**Assumption (logged)** from A-06); test both starting orientations on devices.
- After backgrounding, calls, or permission loss, stop capture and offer completed durable segments for Review or Record Again. “Keep going” is available only after append/stitching passes device validation. A force-quit before a segment is durable carries no recovery promise.
- Physical iOS and Android scenarios use synthetic media and are recorded in the recovery checklist.

### Behavior spec

- **Deletion, recovery, expiry, retention:** Discard and Record Again delete only segments referenced by that draft after a tombstone succeeds. A tombstone/write failure keeps the media. Ordinary unsent drafts expire 14 days from creation with a reminder from day 7 and a 3-day expiry warning (decided by Jake, 2026-10-15); restored/recovered drafts never auto-expire. Segments follow their draft's retention. Cloud upload keeps the local draft until checksum-confirmed finalization; the cloud target expires incomplete server media 7 days after the last chunk (**Assumption (logged)**, not current behavior). A-05 global erasure removes every Story copy and reapplies tombstones on restore.
- **Permissions:** A Reader can record, review, continue, and add only their own draft. A Parent does not take ownership of a Reader's draft. Unassigned recovered files require “Choose Reader”; the assigned Reader is the only person who can Add.
- **Reader attribution:** Segment records carry the draft's original Reader ID and display attribution. Unknown origin remains unknown; do not infer a Reader from the last signed-in account. Submitted card copy remains “Read by [Reader name]” or “Read by someone special”.
- **Offline and failure states:** Segment capture and local review work without network. Upload requires internet; retain the local copy and offer “Try Again”. Checksum or stitching failure cannot delete an intact segment. Use “Your Story is still here.” after interruption; A-06 copy for a partial recording is “We saved part of your Story.”
- **Interruption and edge cases:** Stop capture on leaving the foreground, lock, call, low storage, or permission loss; keep only completed durable segments as a reviewable draft. Never record in the background. Follow the OS microphone route and show “Microphone changed” non-blockingly. Pause/resume and camera switching remain within one Story; orientation locks to the starting orientation for each take, and portrait and landscape starts are both supported (**Assumption (logged)**). Do not promise stitched continuation until device-tested. At 25 minutes show “5 minutes left”; auto-finish at 30 minutes (working values; deferred by Jake, 2026-10-15, until measured on a physical phone). If storage is low, cap the take; if storage runs out, preserve the captured portion and never auto-delete another draft. If permission is revoked, keep saved work and offer the existing Settings route. An app kill or battery loss before a segment is durable carries no recovery promise; a durable segment remains available after relaunch. On app update, migrate every draft and pending upload without changing attribution or deleting media. Partial corruption follows the checksum behavior above; unreadable manifests/backups remain protected for repair. These A-06 targets remain **Assumption (logged)** until physical-device validation.
- **Exact UI copy:** “Stories can be up to 30 minutes.” (working value; deferred until phone measurement); “Your Story is still here.”; “We saved part of your Story.”; “Microphone changed”; “5 minutes left”; “Your phone is almost full. You can record about [N] minutes.”; “Part of this Story couldn't be saved.”; “This recording couldn't be saved. Please record again.”; permission state “Camera or microphone is turned off” / “You can turn them on in Settings, then come back here.” / “Open Settings” / “Try again”. These A-06 values are **Assumption (logged)** until physical-device validation.

### Exact verification commands

Run from apps/app:

~~~sh
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec expo lint --max-warnings 0
pnpm exec expo export --platform web --output-dir /tmp/story-web-export
pnpm run test:sweep
node ../../scripts/prototype-check.cjs
pnpm exec expo run:ios
pnpm exec expo run:android
~~~

Run recording/recovery scenarios on physical devices in development builds; simulator or Expo Go results do not establish camera recovery behavior.

### Gotchas

Run pnpm inside apps/app. Expo Go cannot load custom native modules; use development builds for native segment/hash changes. Preserve all unresolved media and never sweep an unaccounted segment. No real family media or real child names.

## 7. Day-7 reminder and on-device encryption

### Context

Ordinary local drafts currently expire after 14 days from creation; restored/recovered drafts never auto-expire. Keeping the day-7 reminder alongside the 3-day expiry warning was decided by Jake, 2026-10-15. The 3-day warning and day-7 reminder shipped in PR #47; app-level encryption is not implemented. Platform-managed file protection is an **Assumption (logged)** and needs physical-device verification. A-06 requires a documented app-key lifecycle and tested restart, update, restore, and key-loss behavior before app-level encryption is safe.

### Exact files and modules

Existing app files:

- apps/app/src/data/local-manifest-core.ts
- apps/app/src/data/local-story-repository.ts
- apps/app/src/data/local-store.ts
- apps/app/src/app/index.tsx
- apps/app/src/components/bookshelf/recovered-recording-card.tsx
- apps/app/src/components/bookshelf/story-card.tsx
- apps/app/src/data/recording-repository.ts
- apps/app/src/data/sweep-policy.ts
- apps/app/src/components/themed-text.tsx
- apps/app/app.json
- apps/app/package.json and apps/app/pnpm-lock.yaml for selected SDK-compatible secure-key/encryption packages

New files, if the chosen implementation needs separate modules:

- apps/app/src/components/bookshelf/draft-reminder.tsx for the non-destructive day-7 reminder.
- apps/app/src/data/draft-key-store.ts for platform secure key storage.
- apps/app/src/data/encrypted-media.ts for streaming media encryption/decryption.
- Backward-compatible local manifest migration for a per-draft reminder dismissal timestamp.

### Acceptance criteria

- At 168 hours after createdAt, an eligible unsent ordinary draft shows a non-destructive Bookshelf reminder on the next Bookshelf visit; do not round to the start of a calendar date.
- Persist a reminderDismissedAt value by draft ID and migrate existing manifests without losing drafts, backups, tombstones, or protected clips.
- Dismissal persists per draft and the reminder does not recur. Review opens that draft; Finish begins the add flow; Discard uses the existing destructive confirmation. There is no snooze action (**Assumption (logged)**).
- Recovered/restored drafts, active recovery checks, submitting drafts, and submitted Stories never receive the reminder (**Assumption (logged)**).
- Ordinary drafts keep the existing day-14 expiry from createdAt (A-06 decided, Jake, 2026-10-15). Show the 3-day expiry warning per the [behavior spec](decisions.md#a-06-draft-expiry-behavior-spec); the pending take and drafts touched in the last 10 minutes are protected. Recovered/restored drafts and any draft under a recovery check do not silently expire.
- Encrypt media at rest with a documented per-install key lifecycle backed by platform secure storage. Media remains readable after restart and app update. Key loss or invalidation never silently deletes the only copy.
- Define rotation, migration, failed decrypt, device restore, discard, and expiry behavior before implementation. Verify all with synthetic media on physical devices.

### Behavior spec

- **Deletion, recovery, expiry, retention:** Reminder is non-destructive. Dismissal is stored against the ordinary draft and suppresses future reminders; it never alters expiry and never suppresses the 3-day expiry warning, which replaces the reminder on that card once it applies. Discard and expiry remove only the draft's own accounted media after the protection/tombstone write succeeds. Ordinary unsent drafts expire 14 days after createdAt; reminder eligibility begins at 168 elapsed hours; recovered/restored drafts never auto-expire and are excluded from reminders. If decryption or key access fails, retain ciphertext and block automatic cleanup until recovery is possible. Cloud A-05 deletion remains a separate path (hidden right away, restorable for 30 days, purge begins at day 30). The 168-hour threshold, per-draft permanent dismissal, and exclusions are **Assumption (logged)**.
- **Permissions:** Reminder appears only to the Reader who owns that draft. A Parent sees no private local draft belonging to a Reader. Any Reader may have a separate role on another Bookshelf, but that does not grant access to this draft.
- **Reader attribution:** Keep original readerId and Bookshelf ID in the manifest alongside encrypted media; never relabel on restore. Keep “Read by [Reader name]” when the draft becomes a submitted Story.
- **Offline and failure states:** Reminder and local playback work offline. If encryption/decryption fails, do not delete the ciphertext or present the recording as lost; preserve it and offer a retry or restore path. Cloud upload still needs internet and retains local media until confirmation.
- **Exact UI copy:** Reminder “You have a Story waiting to be added”; actions “Finish”, “Review”, “Discard”, and “Dismiss”. Keep “Your Story is still here.” after recovery. For failed save use “We couldn't save your Story yet.” For a protected recovery state use “We need to check older recordings before deleting anything.” For a saved-record load failure use “We couldn't open your saved Stories.” with “Try again”. Do not claim the Story is lost. The day-7 reminder, 14-day expiry, and 3-day warning were decided by Jake, 2026-10-15; the 168-hour threshold, dismissal rule, and recovered/restored reminder exclusions remain **Assumption (logged)**. For the 3-day warning copy see the [behavior spec](decisions.md#a-06-draft-expiry-behavior-spec).

### Exact verification commands

Run from apps/app:

~~~sh
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec expo lint --max-warnings 0
pnpm exec expo export --platform web --output-dir /tmp/story-web-export
pnpm run test:sweep
node ../../scripts/prototype-check.cjs
pnpm exec expo run:ios
pnpm exec expo run:android
~~~

Run restart, update, backup-restore, key-loss, discard, and expiry scenarios on physical iOS and Android development builds using synthetic media.

### Gotchas

Run pnpm inside apps/app. Secure storage or encryption native modules need a development build; Expo Go cannot load custom native modules. Never delete the only ciphertext on a key failure. No real family media or real child names.

## 8. Recording and playback validation

### Context

The app has camera capture, local storage/recovery, and sample Story playback, but physical-device evidence is incomplete. A-07 baseline is decided (iOS 17+, Android 10+, current Chrome/Safari/Firefox; system text scaling and screen-reader labels; no captions in v1). Collect evidence against that baseline without claiming broader support than was tested.

### Exact files and modules

Existing docs and app files:

- docs/testing/recording-recovery-spike.md
- docs/plan/decisions.md and docs/plan/open-questions.md
- apps/app/src/components/record/camera-recorder.tsx
- apps/app/src/components/record/permission-gate.tsx
- apps/app/src/components/player/story-player.tsx
- apps/app/src/components/player/media-element.ts and apps/app/src/components/player/media-element.web.ts
- apps/app/src/app/story/[id].tsx

New file: docs/testing/recording-playback-results.md if the existing recovery checklist cannot hold the browser and accessibility evidence.

### Acceptance criteria

- Run applicable recording and recovery checklist scenarios on a physical iPhone and Android phone using development builds and synthetic media.
- Validate native playback, Safari and the A-07 browser baseline, keyboard controls, screen-reader labels/actions, system text scaling, portrait and landscape phone layouts, and playback failure behavior.
- Record device model, OS/browser version, app build, scenario, steps, result, and remaining failure. Screenshots/logs contain no real names, accounts, contact data, or family media.
- Compare results to the A-07 baseline; label any gaps honestly and turn failures into concrete progress rows. Do not claim support beyond tested devices/browsers.

### Behavior spec

- **Deletion, recovery, expiry, retention:** Test only synthetic media. Delete test drafts and cloud objects after each run; confirm test cleanup follows draft-specific tombstones and does not sweep backups/protected clips. Do not alter A-05's 30-day deletion policy or A-06's local/server expiry while validating.
- **Permissions:** Test Parent and Reader accounts separately. A Reader must not see another Reader's Story or recover another person's draft; a Parent may see all submitted Stories on the owned Bookshelf. Include direct Story-route and signed-playback denial cases if cloud integration is available.
- **Reader attribution:** Verify original Reader attribution through interruption, recovery, restore, upload, and playback. Unknown attribution remains unknown until “Choose Reader”; it never defaults to the person running the test.
- **Offline and failure states:** Disconnect during upload and playback. The local recording remains available after upload failure; “Try Again” does not create a second Story. Playback failure keeps the rest of the Bookshelf usable and shows PRD error copy. No offline playback is promised.
- **Exact UI copy:** Capture and verify exact PRD strings including “Your Story is still here.”, “Your Story is safe. ❤️” (failure screen deferred from MVP; as built, “Your Story is still here. Please try again.”, DRIFT-08), “Try Again”, “We couldn't play this Story right now.”, “Check your connection and try again.”, “Up Next”, and “The End ❤️”. Do not capture the UX-reference “You can close the app” promise; A-06 says it is not an MVP promise.

### Exact verification commands

Run from apps/app:

~~~sh
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm exec expo lint --max-warnings 0
pnpm exec expo export --platform web --output-dir /tmp/story-web-export
pnpm run test:sweep
node ../../scripts/prototype-check.cjs
pnpm exec expo run:ios
pnpm exec expo run:android
~~~

Run the device checks on physical development builds. Add the actual browser/device test procedure and result to the checklist; there is no browser E2E test script in apps/app/package.json.

### Gotchas

Run pnpm inside apps/app. Expo Go cannot load custom native modules; camera, storage plugins, or other native configuration require development builds. Use only synthetic media and names; never real family media or real child names.

## 9. Parent setup and Your Library

### Context

The current app has one synthetic Bookshelf. The PRD includes account/profile setup, Parent creation of children and Bookshelves, Your Library across multiple Bookshelves, and reuse of existing Stories when a Parent adds a child. Build this on the cloud identity and repository from item 4. PR #38 stack headers do not implement these product journeys.

### Exact files and modules

- apps/app/src/app/index.tsx and apps/app/src/app/_layout.tsx
- apps/app/src/domain/types.ts and the asynchronous StoryRepository contract introduced in item 4
- New Your Library and Bookshelf routes/components, named in the implementation PR
- docs/design/product-requirements.md §§8.1, 8.5, 9.2–9.4, and 10.1

### Acceptance criteria

- A signed-in Parent can complete basic profile setup, create a Child and Bookshelf, and return to Your Library.
- Profile setup offers an optional Reader/Parent profile image, and Child creation an optional photo or avatar (PRD §§9.2, 9.4); skipping uses the warm fallback (initials/illustration). Images are family content: IDs only in logs.
- Your Library lists every Bookshelf the person may access and no other Bookshelf. The selected Bookshelf remains the route context when opening a Story or returning from the Player.
- A Parent can add a second Child and choose to reuse eligible Stories, invite Readers later, or defer; reusing a Story creates availability links without duplicate Story/media records.
- Creating a Bookshelf does not automatically grant its Readers from another Bookshelf access. Unknown Bookshelf/Story IDs show unavailable states and never resolve to fixtures.
- Load, authorization, and network errors retain the current identity and offer retry where applicable; they do not fall back to local sample data.

### Behavior spec

- **Permissions:** A Parent sees only owned Bookshelves and their Stories. A Reader sees only Bookshelves where they have an active relationship and only their own Stories there. A child has no account.
- **Deletion and retention:** Deleting a Bookshelf removes its access links for that Parent; a Story shared elsewhere remains available there, and a Story left with no links enters the 30-day purge (Jake, 2026-10-16). Account and global Story deletion follow A-05 and item 12.
- **Offline and failure states:** Cloud Library requires a network. Keep the last route context when retrying; unknown IDs use the unavailable copy in item 1.

## 10. Reader invitations and management

### Context

The PRD includes Reader invitations, pending/accepted/expired/declined states, cancellation, duplicate prevention, and removal/re-invitation. Depend on item 4 Auth and item 9 Bookshelf ownership. Email delivery and seven-day expiry are decided (Jake, 2026-10-15); token replacement and invited-account matching are **Assumption (logged)**.

### Exact files and modules

- apps/app/src/domain/types.ts and Supabase invitation/membership migrations from item 4
- New Parent Readers and invitation routes/components, named in the implementation PR
- Supabase RLS and Edge Function authorization from item 4
- docs/design/product-requirements.md §§8.2, 9.5, and 10.3–10.4

### Acceptance criteria

- A Parent selects one or more owned Bookshelves, enters an email, and sends an invitation. The invitation expires seven days after issue. Resend creates a new token and invalidates the previous token; cancellation invalidates it (token handling provisional, **Assumption (logged)**).
- Acceptance requires authentication with the invited email (case-insensitive match). A different signed-in account receives no access until it uses the invited address. Do not merge identities based on similar or different contact details (provisional, **Assumption (logged)**).
- Duplicate active and pending invitations show the PRD copy. Expired and declined invitations grant no access; a Parent can send a corrected/new invitation after cancellation, expiry, or decline.
- Removing a Reader immediately blocks their Bookshelf access, including their own past Stories. Re-inviting restores access to their own existing Stories there (decided by Jake, 2026-10-15); Parent and child access to the Stories remains.
- RLS denies direct access to the same Bookshelf and Stories after removal, not only the Library listing.

### Behavior spec

- **Invitation lifetime:** Seven days from creation; store expiry server-side. Resend replaces the token; cancellation revokes the token and pending relationship. These details are **Assumption (logged)**.
- **Permissions and attribution:** Relationship status is per Bookshelf. Removal changes access, not Story ownership or Reader attribution. Re-invitation restores only the removed Reader's relationship; it never exposes another Reader's Stories.
- **Failure states:** Expired links offer a request-new-invitation path. Network or authorization failures do not activate the relationship; retry is idempotent.

## 11. Book catalog and Personal Story prompts

### Context

The PRD includes public-domain book search, manual entry when a book is unavailable, and optional Personal Story prompts. P-02 is decided: Open Library, US only, with manual entry as the fallback. Search and manual entry share the same US public-domain eligibility rule. **MVP status (DRIFT-13) (Jake, 2026-10-31, as relayed by Cid; pending Jake's merge of PR A):** Open Library search is deferred from MVP; MVP searches a curated in-app public-domain collection (`components/record/story-selection.tsx`), with manual entry. The Personal Story title is added at review, not on the prompt screen (DRIFT-16).

### Exact files and modules

- apps/app/src/domain/types.ts and the Book/Story fields from item 4
- New book catalog adapter and Reader book/prompt selection routes, named in the implementation PR
- Supabase Book records/migrations introduced in item 4
- docs/design/product-requirements.md §§8.3, 9.8–9.10, 10.7, and 11

### Acceptance criteria

- Search results include only books whose public-domain eligibility is supported for the selected territory; show title, author, cover where available, and source reference.
- Manual entry applies the same territory/eligibility rule as catalog results and requires the PRD public-domain confirmation. It cannot be used to bypass a search result's rights restriction.
- Personal Stories allow an optional PRD prompt or no prompt; the optional title is added at review (DRIFT-16). Story type, Book, title, and prompt survive review, upload, card display, and playback as specified in item 4.
- (Deferred from MVP, DRIFT-13.) Configure Open Library for US public-domain eligibility before showing production book search results; manual entry uses the same rule and the PRD public-domain confirmation.

### Behavior spec

- **Eligibility:** Open Library + US territory define one shared rule for search and manual entry. Do not surface copyrighted books or unsupported editions.
- **Failure states:** A catalog outage may permit eligible manual entry under the same US public-domain rule; never silently change territory or treat an unverified book as eligible.

## 12. Story sharing, deletion, and Parent notifications

### Context

The PRD includes adding an existing Story to other Bookshelves, removing availability from one Bookshelf, deleting a Story everywhere, and notifying the owning Parent. Build after items 4, 9, 10, and 11. A-05 defines deletion timing; P-05 is decided (confirm screen that names the Story, then 30-day restore through Recently Deleted). On 2026-10-16 Jake decided that a Story creator can delete it (soft delete, 30-day restore, full purge), a Parent can remove another creator’s Story from their own Bookshelf, and a Story's last unlink starts the same purge. Cloud deletion is tracked in PR #55. In-app-only Parent notification is decided (Jake, 2026-10-15). **MVP status:** Recently Deleted is built in PR #79, per Freya’s design; Your Library shows creator-deleted Stories with title, days remaining, and **Restore**. Parent notifications remain deferred from MVP (DRIFT-13); Parent removal restore stays inline on the Story page with no Undo toast (PRD §10.6).

### Exact files and modules

- apps/app/src/domain/types.ts and Story–Bookshelf availability from item 4
- New Parent Story-management and notification-center routes/components, named in the implementation PR
- Supabase Story availability, deletion/tombstone functions, and RLS from item 4
- docs/design/product-requirements.md §§8.5, 9.6, 10.5–10.7, and 12

### Acceptance criteria

- A Parent can share one Story to another owned Bookshelf without duplicating media. An existing target link cannot be added twice. Removing from one Bookshelf does not remove access on other Bookshelves.
- **Delete Story (creator only):** after the P-05 named confirm, the Story is hidden from everyone right away (soft delete) and listed in Recently Deleted in Your Library for 30 days (built in PR #79, per Freya’s design); the row shows title, days remaining, and **Restore**.
- **Remove from this Bookshelf (Parent):** unlinks only that Bookshelf's story_bookshelves row; other Bookshelves and families are unaffected. Offer **Undo** right after removal, restoring the same link (Jake's preference if cheap; mechanism **Assumption (logged)**). As built: **Restore to Bookshelf** on the Story page right after removal (DRIFT-12).
- After the last link is removed, the Story enters the same hosted purge window but does not appear in Recently Deleted; the removing Parent restores the link with **Restore to Bookshelf** on the Story page.
- A Parent's formal erasure request removes only their own Bookshelf link; a request about their own child appearing in the Story hides it on every Bookshelf right away and is not Reader-restorable (exception pending counsel confirmation; Jake, 2026-10-16).
- 30 days after a Reader delete or after the last link is removed, the server sweep begins purging database rows, every Storage object under the Story prefix (including orphaned unpublished segments and objects not in media_paths), and Mux assets found by passthrough, including assets never recorded in the database. The sweep is idempotent and safe to rerun; backup restores replay tombstones. Formal erasure requests follow the same timeline (A-05).
- Removed Readers and other families cannot delete, remove, or restore; RLS/server checks deny them, with tests.
- Reader-submitted Stories are immutable to Readers, except that the owning Reader may edit the Story title (Jake, 2026-10-15) and listener note (Jake, 2026-10-17; items 14 and 14a) at any time and delete their own Story (Jake, 2026-10-16). Parents cannot edit titles or notes on Stories recorded by someone else; a Parent who recorded a Story is its owning Reader for these edits (DRIFT-21). Ordinary Reader account deletion preserves Story attribution; formal erasure is a separate request and deletes the Reader's Stories under A-05.
- (Deferred from MVP, DRIFT-13.) The Parent receives one in-app notification per finalized Story, can mark it read, and tapping it opens that Story (in-app only decided by Jake, 2026-10-15; mark-read and tap-through per PRD §12). The notification names Reader, child, and Book/title when known. Reader confirmation stays in-app; no push/email is sent.

### Behavior spec

- **Deletion and recovery:** a Parent's **Remove from this Bookshelf** changes only that link; the Story page offers **Restore to Bookshelf** right after removal. A creator's **Delete Story** hides the Story immediately after the P-05 named confirm, then lists it in Recently Deleted in Your Library for 30 days with title, days remaining, and **Restore** (built in PR #79, per Freya’s design). A Story with no links left follows the same hosted purge timeline but does not appear in Recently Deleted; the removing Parent restores that link from the Story page. A Parent's formal erasure is limited to their own Bookshelf, except for their own child appearing in the Story (erased everywhere; pending counsel) (Jake, 2026-10-16).
- **Notification delivery:** Event creation is idempotent on submission ID. In-app-only delivery is decided (Jake, 2026-10-15); mark-read and Story tap-through follow the PRD §12 requirement; delivery must not notify the wrong Parent or disclose another Bookshelf's Story.
- **Privacy gate:** Do not use real family media until the A-08/counsel/processor prerequisites and item 13 operations acceptance pass.

## 14. Optional Story title

### Context

Jake decided on 2026-10-15 (relayed by Zidane) that the Reader can give each Story an optional title on the post-recording review screen, where the listener note is added. Plan only; not implemented. Spec: [PRD §9.14](../design/product-requirements.md) and [decisions](decisions.md#story-title-behavior-spec).

### Exact files and modules

- Draft review screen and note input (from PR #39), Story/draft types and the local manifest, StoryRepository, Story card and Player heading; exact paths named in the implementation PR.
- Supabase Story record from item 4: add a separate nullable `reader_title` column (migration) because the existing `stories.title` already carries the Book or Personal Story title; the local manifest gets a matching separate field (**Assumption (logged)**).

### Acceptance criteria

- The review screen shows **Story title (optional)** with placeholder **Give your Story a name**, alongside the listener note.
- Input is capped at 60 characters and trimmed; empty saves no title.
- Prefill withdrawn: §9.10 has no title field, so a new Story's title field starts empty (a resumed draft keeps its saved title) (DRIFT-16) (Jake, 2026-10-31, as relayed by Cid; pending Jake's merge of PR A).
- With no title, cards and Player show the Book title (Book Reading), the prompt (Personal Story), or otherwise “Untitled Story” (Freya, 2026-10-16); a blank or all-space title uses the same chain, so “Untitled Story” appears only when there is no Book title or prompt. Cloud summaries must carry the Book title so the fallback works there too. The default is never stored.
- The title survives Record Again, relaunch, recovery from the primary manifest, and upload. It is stripped from local recovery backups (Freya, 2026-10-16); a draft restored from a backup has no title and shows the default; existing drafts and Stories migrate with no title and lose nothing.
- The title never appears in logs, error reports, analytics, or Mux metadata; tests assert IDs only.
- The owning Reader can edit the title at any time, including after submission (Jake, 2026-10-15), from **Edit title** in the Story's menu on the card and in the Player (**Assumption (logged)**). Same limit and default rules; clearing restores the default. Parents and other Readers cannot edit it, except that a Parent who recorded the Story is its owning Reader (DRIFT-21). Editing requires an active Reader relationship to a Bookshelf where the Story is available: a removed Reader cannot edit until re-invited (Jake, 2026-10-15 removal rule). A later edit does not rewrite an already-delivered Parent notification (**Assumption (logged)**). The edit updates only the title field and never touches media, attribution, Bookshelf links, or the note.

### Behavior spec

- **Permissions:** only the owning Reader sets or edits the title (server-enforced after submission); anyone who can watch the Story on that Bookshelf sees it.
- **Deletion:** deleting or discarding the Story/draft removes the title with it.
- **Privacy:** same as listener notes; IDs only outside the Story record. Titles are never written to local recovery backups (Freya, 2026-10-16).

### 14a. Listener note editing after publish (P-10)

Decided by Jake, 2026-10-17 12:32 PM ET (relayed by Zidane); in progress in draft PR #59.

**Acceptance criteria**

- The owning Reader sees a note editor on the Story details page: **Note to your listener (optional)**, placeholder **Add a note for this Story**, counter **[count]/280**, **Save note** / **Saving…**, then **Note saved**; on failure **We couldn't save this note. Try again.**
- Cap 280 characters. Clearing the note removes it.
- Only the Reader who recorded the Story, with an active Reader relationship to a Bookshelf where the Story is available (as with titles), can edit; removed Readers cannot until re-invited. Parents and other Readers see the note read-only with **Only the Reader who recorded this Story can change its note.** Parents cannot edit notes or titles on Stories recorded by someone else; a Parent who recorded the Story is its owning Reader (DRIFT-21).
- Scope: local-only. Note text stays on the device: no sync, never in the Supabase publish payload, and the existing `stories.note` column is always written as null; tests assert the payload never contains note text.
- Note text never appears in logs. A later edit does not re-notify the Parent (**Assumption (logged)**). The edit changes only the note, never media, attribution, title, or Bookshelf links.

## 15. Recording setup and controls

### Context

PRD §§9.12–9.13 specify a setup/tips screen, a three-second countdown, Pause/Resume, Switch camera, an active “Recording” indicator, and a leave warning with a second discard confirmation. Master has front-camera capture, a timer, and a Stop confirmation only.

### Acceptance criteria

- First-time tips appear before the first recording and can be skipped; later recordings go straight to setup.
- A visible three-second countdown precedes capture; the Reader can cancel during it.
- While recording, an accessible “Recording” indicator and elapsed time are shown.
- Pause/Resume and Switch camera follow PRD §9.13; paused parts join into one take (**Assumption (logged)**).
- Leaving mid-recording asks first; discarding asks a second time, per PRD copy. Nothing is deleted without both confirmations.
- Interruptions keep the A-06 behavior and copy (“Your Story is still here.”).

### Behavior spec

- **Recovery:** follow A-06; never promise recovery after force-quit during active capture.
- **Permissions:** camera/microphone denial shows the PRD explanation and a Settings path.
- **Accessibility:** controls have screen-reader labels and 44 pt targets (A-07).

## 16. Recipient Bookshelf selection

### Context

Decided by Jake, 2026-10-17, relayed by Zidane: the record flow decides which Bookshelf or Bookshelves a Story goes to, using a multi-select picker at review time, including when recording started from a specific Bookshelf. PRD §9.11 and §9.14. PR #51 (draft) currently implements a single-choice picker on the general entry point only and must be updated.

### Acceptance criteria

- The review screen shows a multi-select picker with heading “Which Bookshelves should this Story go to?” and hint “Choose at least one Bookshelf.”
- It lists every Bookshelf the person may record to (active Reader relationships and, for a Parent, their own children's Bookshelves), with each child's name.
- Starting from a Bookshelf preselects it; a general entry point preselects nothing (**Assumption (logged)**).
- At least one Bookshelf is required; the add action is disabled until one is picked. With exactly one eligible Bookshelf, the picker still shows it preselected (**Assumption (logged)**).
- Picks are saved with the draft (manifest field, backward-compatible migration) and restored on relaunch and recovery, including recovery from the backup.
- At recovery or publish, picks for Bookshelves the Reader can no longer record to are dropped; if none remain, the Reader must pick again (**Assumption (logged)**).
- Publishing links the Story to every picked Bookshelf in one idempotent step (one Story, no duplicate media). Nothing is linked before publish. Whole-Story restore in Recently Deleted keeps the existing links; Parent **Restore to Bookshelf** restores that one removed link.
- Add-action copy: “Add to [child]'s Bookshelf” for one pick, “Add to [N] Bookshelves” for several (**Assumption (logged)**).

### Behavior spec

- **Notifications:** one in-app notification per distinct owning Parent per submission, naming that Parent's picked Bookshelves; idempotent on (submission ID, Parent) (**Assumption (logged)**).
- **Permissions:** never list a Bookshelf the person cannot record to; a removed Reader's Bookshelf disappears, including from saved picks.
- **Recovery:** picks are draft data; they survive relaunch, pending-take recovery, and backup recovery. They are IDs only and carry no family content.
- **Privacy:** Bookshelf IDs only in logs.

## 17. Reader-scoped Story visibility

### Context

PRD §§9.4 and 10.2: on a Bookshelf, a Reader sees only the Stories they recorded; a Parent sees all. **Status: repository filtering done via [PR #50](https://github.com/ali-peace/story-app/pull/50) (merged 2026-10-15):** fixture, local, and Supabase reads filter by Reader ownership, and signed-out remote screens fail closed. Remaining criteria below (labels, Player next-Story) are verified with Roadmap 1.

### Acceptance criteria

- With a Reader identity, the Bookshelf shows only that Reader's Stories (“Your Stories”); with a Parent identity, all Stories.
- The same rule holds for the local and Supabase repositories, with tests for both.
- Player “next Story” never advances to a Story the viewer cannot see.

### Behavior spec

- **Privacy:** filtering happens in the repository, not only in the UI. Must be fixed before real accounts.

## 18. Watercolor Garden illustrations

### Context

design-language.md calls for original hand-painted garden details. PR #42 shipped the palette, fonts, and card shapes but no illustrations.

**Status (2026-10-22):** Implemented and merged in PR #66 (original bundled SVG
art in the Bookshelf header, missing-cover Story tiles, recording setup, and
empty states). Visual acceptance on supported phone and browser configurations
remains unverified.

### Acceptance criteria

- Original decorative art (leaves, stems, small flowers, washes) on the Bookshelf, Record, and empty states, per the design language and mockups.
- Art stays away from text and touch targets, keeps contrast targets, and depicts no protected characters.
- Assets are bundled locally and sized for phone and web.

### Behavior spec

- Decorative only: marked hidden from screen readers; no layout change at large text sizes.

## 13. Production operations and real-data readiness

### Context

P-06 is decided: Jake and Ali own operations; EAS for builds/releases; Supabase built-in backups; family email inbox for privacy requests. A-08 still requires Freya/counsel/vendor evidence before real family media. This item produces runbooks and rehearsals before any real-data gate is cleared.

### Exact files and modules

- New docs/operations/production-readiness.md
- New docs/operations/backup-restore.md
- New docs/operations/privacy-requests.md
- New docs/operations/release-and-incident.md
- Cloud migrations, functions, monitoring configuration, and secret management introduced by item 4
- docs/decisions/A-08-region-residency-storage.md and docs/architecture/decision-register.md

### Acceptance criteria

- A named owner and escalation contact are recorded for hosting, releases, monitoring, backup/restore, and privacy requests.
- A synthetic-data backup restore is rehearsed; restore reapplies deletion tombstones before any restored Story is served. Vendor deletion and backup windows are recorded and meet A-05/A-08 requirements.
- Runbooks cover account/Story erasure, consent withdrawal after counsel approval, incident response, monitoring and alert response, release, rollback, key rotation, and support escalation. Logs and evidence contain IDs only, not names or media URLs.
- A release/restore exercise and privacy-request exercise pass before production credentials or real family media are enabled. Until then, use synthetic accounts and sample clips only.

### Behavior spec

- **Owner and gates:** Jake and Ali own operations (P-06). Freya/counsel/vendor confirmations remain A-08 gates; the roadmap does not treat free-tier availability as operational readiness.
- **Deletion and recovery:** Privacy requests follow the approved A-05/A-08 path. Restores replay tombstones before serving data. If vendor deletion evidence or restore integrity is unavailable, block real-data use and preserve the request for manual handling.
- **Failure states:** Incident procedures define who disables uploads, how affected families are contacted, and how access is restored or erased after recovery. Do not put personal data in monitoring dashboards.
