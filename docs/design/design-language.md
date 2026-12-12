# Family Story — Watercolor Garden design language

**Decision:** Jake selected option A, “Watercolor Garden,” on 2026-10-15.
**Status:** Direction selected; palette and fonts implemented in PR #42. The initial original vector illustrations are implemented in `apps/app/src/components/garden/garden-artwork.tsx`; see Roadmap 18 for rollout status.
**Copy rule:** The PRD is the source of truth. If a mockup differs, use the PRD and P-07 terminology.

## Sources and references

- Design decision sources: [README](../plan/assets/watercolor-garden/README.md), [SPEC](../plan/assets/watercolor-garden/SPEC.md), and the [Bookshelf](../plan/assets/watercolor-garden/bookshelf.png) and [Record](../plan/assets/watercolor-garden/record.png) mockups.
- Checked-in visual references (same selected mockups): [Bookshelf](../plan/assets/watercolor-garden/bookshelf.png) and [Record a Story](../plan/assets/watercolor-garden/record.png).
- Product rules and exact required copy: [MVP PRD](product-requirements.md), [decision register](../architecture/decision-register.md), and [P-07 terminology](../architecture/decision-register.md).

The selected direction is an airy storybook garden: cream paper, soft sage and blush watercolor blooms, original hand-painted leaves and flowers, gently irregular rounded cards, Cormorant Garamond headings, and Lora body type. The 390×844 mockups are visual references, not fixed layout sizes.

The mockup sample names and content are not production fixtures. Use synthetic names such as Test Child A and invented sample media. Draw original decorative art only. Do not depict or imitate Beatrix Potter characters or use protected book illustrations.

## Product and platform constraints

| Constraint | Source |
|---|---|
| Phones only for the first release; no iPad/tablet layout. Minimums: iOS 17+, Android 10+, current Chrome/Safari/Firefox; system text scaling and screen-reader labels; no captions in v1. | A-07, decision register |
| Portrait and landscape are supported; landscape is recommended for Book Reading, never required. | PRD §9.12; decision register |
| Web playback is in the first release; web does not record. | A-02, decision register |
| Internet is required for cloud upload and playback; offline playback is future scope. | PRD §13; decision register |
| One Story can be available on more than one Bookshelf without duplicating its media. | PRD §10.5 |
| Parent and Reader permissions are contextual to each Bookshelf. A Reader sees only their own Stories; a Parent sees all Stories on that Bookshelf. | PRD §10.1–10.3 |
| On Parent surfaces, the Reader remains attributed as “Read by …” where their name is available; Reader Story cards omit that attribution. | PRD §9.4 and §9.16; A-05 |

## Color tokens

The values below are sampled from option A's HTML. Keep watercolor washes decorative and low contrast; use semantic foreground tokens for text and controls. If a sampled pair misses the contrast target, adjust the text or control color while preserving the garden palette.

| Token | Starting value | Use |
|---|---|---|
| page | #f8f3e7 | Outer page / app background |
| paper | #faf6eb | Main surface and screen background |
| paper-card | rgba(255,253,247,.9) | Story and tip cards |
| ink | #433e35 | Primary text |
| ink-strong | #3e3a32 | High-emphasis text and status bar |
| leaf | #465642 | Headings and selected garden details |
| muted | #817c68 | Secondary text; adjust for contrast where needed |
| sage | #718567 | Primary action and positive emphasis |
| sage-light | #859873 | Primary action gradient highlight |
| sage-wash | #bfd0ad | Decorative watercolor wash |
| blush-wash | #eed0c7 | Decorative watercolor wash |
| butter-wash | #ead9a9 | Decorative watercolor wash |
| leaf-line | #738765 | Original leaf and vine linework |
| flower | #d78f88 | Small floral accent only |
| record-berry | #bd6d69 | Record control |
| player-chrome | #37352e | Player control surface |
| error | #7a3948 | Error text; verify contrast on paper |

Use white or warm-paper text on the sage primary button only after verifying the chosen button shade meets the control contrast target. Do not use muted or watercolor accent colors for small body text without checking contrast.

**Implementation contrast check (2026-10-15):** The app uses `muted` `#6c6757` (5.23:1 on paper `#faf6eb`, 5.10:1 on page `#f8f3e7`), a darkened primary button fill `#566b4a` (5.84:1 with white text), and secondary green text `#3d5138` on `#e2e9d9` (6.94:1). The record berry `#bd6d69` is a text-free control surface with 3.41:1 contrast against the page. Error text `#7a3948` on blush notice `#f4e1dc` is 6.64:1; the rose notice rule `#9e5c60` is 4.01:1 against that background. Card fills use solid warm paper `#fffdf7`, an allowed alternative to the sampled translucent fill. Wash colors remain decorative and are never used for text or controls.

## Typography

| Role | Typeface | Guidance |
|---|---|---|
| Display and screen headings | Cormorant Garamond | Medium/Semibold; use for expressive headings and Book titles. |
| Body and controls | Lora | Regular/Medium/Semibold; use for instructions, buttons, labels, and supporting text. |
| Secondary emphasis | Lora Italic | Use sparingly for subtitles and gentle supporting lines. |

The option A font files are CormorantGaramond.ttf, Lora.ttf, and Lora-Italic.ttf. Load fonts before showing branded screens and use Georgia/serif fallbacks on web. PR #42 replaced the earlier Lora + DM Sans setup from PR #28 in apps/app/src/app/_layout.tsx, apps/app/src/constants/theme.ts, apps/app/src/components/themed-text.tsx, and apps/app/src/global.css. Use the licensed local font assets or an SDK-compatible font package; do not fetch fonts at runtime.

The app font package setup loads Lora Regular, Medium, SemiBold, Bold, and Medium Italic for body, control, and tagline roles; Cormorant Garamond Medium, SemiBold, and Medium Italic cover display and heading roles.

Option A specifies a minimum readable size of 13px in its mockup brief. Keep dates and small labels at or above 13px where possible; do not shrink required controls or Story titles to fit. Respect system text scaling and allow titles and instructions to wrap.

## Shape, spacing, and illustration

- Use the existing 4px-based spacing scale and 24px phone gutter. Keep the 44pt minimum touch target already used in the app.
- Story cards use softly irregular 18–20px corners, warm paper fills, a fine warm border, and a light shadow. Avoid sharp double frames or a hard-edged grid.
- Camera preview corners may be more organic than card corners, with a thin warm outline. Keep the camera view and record controls unobstructed.
- Use original, hand-drawn garden details: leaves, stems, small flowers, watercolor blooms, and abstract reading-nook illustrations. Keep ornament away from text and touch targets.
- Book Reading cards use the book cover when available, never a video thumbnail. **Assumption (logged):** for a missing cover, use an original watercolor tile with a large initial and a “Book” badge; Personal Story fallback uses a warm watercolor tile, a heart, and a “Personal Story” badge. This follows option A's mockup and PRD §9.4.
- Keep the existing platform icon components unless a screen's accessibility requires a labeled replacement. Do not add a decorative icon that carries meaning without text.
- Keep one readable column on phones in portrait and landscape. In landscape, allow vertical scrolling rather than clipping cards or controls.

**Assumption (logged): Design and accessibility.** The first Watercolor Garden implementation is light-only, meets WCAG 2.2 AA contrast (4.5:1 normal text; 3:1 large text and UI), respects system font scaling, keeps 44pt touch targets, and reflows to one scrollable column in landscape. See the team assumptions log (outside the repo).

## Voice, labels, and exact copy

The PRD's warm copy wins over any mockup text. In particular, option A's subtitle “A library from loved ones” conflicts with P-07. Use the approved PRD line “Stories from loved ones.” Keep “Your Library” for the collection of Bookshelves and “Bookshelf” for one child's collection.

Capitalize Your Library, Bookshelf, Story, Reader, Parent, and Book (including plurals and possessives) when naming product objects or roles. Keep generic phrases such as “public-domain book” and “personal story”, and words like recording, note, and invitation, lowercase.

Use these exact strings where those screens appear:

| Surface | Required copy |
|---|---|
| Bookshelf header (Parent) | “Bitsy’s Bookshelf” / “Stories from loved ones” |
| Bookshelf / Library section (Reader) | “Stories for Bitsy” (one heading per child; omit the Parent tagline “Stories from loved ones”) |
| Parent empty Bookshelf | “Bitsy’s Bookshelf is waiting for its first Story. ❤️” / “Start with a Story of your own, or invite someone special to read to Bitsy.” / “Add Your First Story” / “Invite Someone to Read to Bitsy” |
| Reader empty Bookshelf | “A Story from you would make this Bookshelf even more special. ❤️” / “Record a Story.” Assumption (logged); the PRD requires a welcoming, record-first state but does not specify its exact copy. |
| Record screen (30-minute limit is a working value, deferred until phone measurement) | “Record a Story” / “Stories can be up to 30 minutes.” / “Tap to start” / “Use sample clip” / “Your Story is saved on this phone.” |
| Recording recovery | “Your Story is still here.” / “We saved part of your Story.” / “Keep” / “Review” / “Record Again” |
| Upload interruption | “Keep the app open while we add your Story.” Do not use “You can close the app. We’ll notify you when it’s ready.” in MVP. |
| Upload failure | “Your Story is safe. ❤️” / “We couldn’t finish adding it to Bitsy’s Bookshelf. We’ll need to try again.” / “Try Again” (target design, **deferred from MVP** (DRIFT-08); as built, the review screen shows “Your Story is still here. Please try again.” and the add action retries; PRD §9.15) |
| Story Player | “Up Next” / “Play Next Story” / “Back to Bookshelf” / “The End ❤️” / “Watch Again” |
| Playback failure | “We couldn’t play this Story right now.” / “Check your connection and try again.” / “Try Again”. When the Story has no clip yet: “We couldn’t play this Story right now.” / “This Story may still be getting ready. Try again in a moment.” / “Try Again” |
| Story attribution (Parent view) | “Read by [Reader name]”; when the name is unavailable, use “Read by someone special.” |
| Story attribution (Reader view) | Omit “Read by …” and the Reader avatar on Story cards; keep title, date, and story-type badge. |

The A-06 line “Keep the app open while we add your Story.” is the honest MVP upload instruction. No copy may claim that a recording will survive force-quit before it is durable or that background upload will finish after the app closes.

## Current implementation touchpoints

The UI pass changes the shared source of visual truth and applies it to every relevant surface:

- Theme and font setup: apps/app/src/constants/theme.ts, apps/app/src/app/_layout.tsx, apps/app/src/components/themed-text.tsx, apps/app/src/components/themed-view.tsx, and apps/app/src/global.css.
- Bookshelf and recovery: apps/app/src/app/index.tsx and apps/app/src/components/bookshelf/.
- Recording and permissions: apps/app/src/app/record.tsx and apps/app/src/components/record/.
- Story Player: apps/app/src/app/story/[id].tsx and apps/app/src/components/player/.
- Brand assets may be used from apps/app/assets/brand/; do not edit dist/.

## Remaining decisions

The color and font direction is selected. Product copy and permissions remain governed by the PRD. A-07 is decided (iOS 17+, Android 10+, current Chrome/Safari/Firefox; system text scaling and screen-reader labels; no captions in v1). P-05 is decided (named confirm, then 30-day Undo via Recently Deleted). See [decisions](../plan/decisions.md).
