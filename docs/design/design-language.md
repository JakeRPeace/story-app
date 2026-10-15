# Family Story — Design language (v1)

**Status:** Draft spec for token implementation. Docs only.
**Rule:** Every item cites its source. Where the docs say nothing, the item is marked **Assumption (gap)** with a proposal for Jake to review. If this spec and the PRD disagree, the PRD wins (README.md L109).

Sources used:
- `docs/product-requirements.md` (PRD)
- `docs/architecture/decision-register.md` (DR)
- `docs/architecture/platform-recommendation.md` (Platform)
- `README.md`
- The browser prototype that the docs name as the UX reference (Platform, "Repository shape": "Keep the current browser prototype in place as the UX reference"): `dist/style.css` and `dist/assets/design/ux-reference.png`. In `dist/style.css`, the "Chair fabric study" block (line 6 onward) overrides the base values on line 2. This spec uses the values that win.

## 1. Constraints

| Constraint | Source |
|---|---|
| **Phones only** in v1. No iPad or tablet layout. | `docs/architecture/decision-register.md` A-07 (partly decided per #27: phones only, no iPad; issue #13) |
| **Portrait and landscape** both supported, never locked. Landscape is recommended for recording, never required. | DR, "Decisions already reflected", 2026-10-07 entry; PRD §9.12 |
| **Web playback is in v1.** Web is for watching and listening, not recording. | `docs/architecture/decision-register.md` A-02 (decided per #27; issue #9); Platform "Platform intent" |
| Web playback must be responsive and accessible. | Platform, "Why this fits" ("make web playback responsive, accessible") |
| Internet is required for playback and upload in the MVP. | PRD §13; DR "Decisions already reflected" |

## 2. Vocabulary

Use the PRD terms exactly: **Your Library**, **Bookshelf**, **Story**, **Reader**, **Parent**, **Book** (PRD §5; DR P-07). "Library" always means Your Library, the set of Bookshelves a person can access. It never means a single Bookshelf (DR P-07). The hierarchy is child → Bookshelf → book → loved one (PRD §3, principle 5).

## 3. Color palette

Values come from `dist/style.css` line 6 (`:root`) unless another line is given.

| Token | Hex | Use | Source |
|---|---|---|---|
| `ink` | `#302f32` | Primary text | style.css L6 |
| `muted` | `#68635e` | Secondary text, dates, captions | style.css L6 |
| `berry` | `#83515d` | Brand and primary action fill, eyebrows, icons | style.css L6, L26 (`.primary`) |
| `berry-pressed` | `#6f3e4b` | Primary hover or pressed state | style.css L27 |
| `rose` | `#aa6e7b` | Hearts, accents, progress accent, notice rule | style.css L6, L16, L37 (notice rule), L42 |
| `clay` | `#9b695e` | Focus outline, text-button hover | style.css L6, L10 (text-button hover), L47 (focus) |
| `sage` | `#657b68` | Status dot, quiet positive accent | style.css L6, L25 |
| `camel` | `#c7a47e` | Warm neutral accent | style.css L6 |
| `paper` | `#fffaf1` | App surface (phone, dialogs) | style.css L6 |
| `page` | `#f3eadb` | Page background (web) | style.css L7 |
| `pink` | `#f5e1e3` (notice background `#f5e4e3`) | Hover tint; notice background | style.css L6; L37 (`.notice`) |
| `green` | `#e3e9df` | Secondary button, tabs, pills | style.css L6, L28 |
| `card` | `#fffaf2` / border `#e2d3bf` | Story card | style.css L33 |
| `thumb-personal` | `#f0d6db` on `#784b58` | Personal Story fallback art | style.css L35 |
| `thumb-book` | `#dce6d8` on `#455c48` | Book fallback art | style.css L36 |
| `stop` | `#f5dce0` on `#813f50` | Stop recording control | style.css L43 |
| `error` | `#9b3f50` | Error text | style.css L2 (`.error`) |
| `player-chrome` | `#37353a` | Player control bar | style.css L41 |
| `scrim` | `#302a2a99` | Dialog backdrop | style.css L46 |

- **Assumption (gap): contrast.** No doc sets a contrast target, and DR A-07 is only partly decided (phones only, no iPad; browsers and accessibility still open). Proposal: WCAG 2.2 AA (4.5:1 for body text, 3:1 for large text and UI). Check `muted` on `paper` before shipping.
- **Assumption (gap): dark mode.** No doc mentions it. Proposal: light theme only in v1. The player's own surface stays dark.

## 4. Typography

| Role | Spec | Source |
|---|---|---|
| Display and headings | **Lora** (serif) 500. h2 27/1.3, h3 20/1.35. Hero h1 uses `clamp(42px,5vw,66px)`. | style.css L1 (font import), L2 (`h1`, `h2`, `h3`) |
| Body and UI | **DM Sans** 400/500/600/700, 16px base. Paragraphs 15/1.65 in `muted`. | style.css L1, L2 (`body`, `p`) |
| Buttons | DM Sans 14px, weight 600 | style.css L2 (`.primary`) |
| Small labels and eyebrows | 11–12px, weight 700, letter-spacing 1.5–2px, `berry` | style.css L2 (`.mini-label`, `.eyebrow`) |
| Card text | Title 14px bold; meta 12px `muted` | style.css L2 (`.story b`, `.story small`) |

- **Assumption (gap): text scaling.** DR A-07 is only partly decided (phones only, no iPad); text scaling is still open. Proposal: respect OS Dynamic Type and font scale, with layouts that wrap rather than truncate titles.

## 5. Spacing scale

No doc defines a spacing scale. The prototype mostly uses 4px steps (8, 12, 16, 20, 24px) plus the off-scale values 10 and 22px (style.css L2: `.top`, `#app`, `.story`, `.choice`). The proposed scale below maps 10→8 or 12 and 22→24.

- **Assumption (gap): spacing scale.** Proposal: `4, 8, 12, 16, 24, 32, 48`, with a phone screen gutter of 22→24px (`#app` padding, L2). Minimum touch target 44×44pt, because PRD §3 asks for low friction for older or less technical family members (see also DR A-07).

## 6. Radii and shadows

| Token | Value | Use | Source |
|---|---|---|---|
| `radius-sm` | 8px | Thumbnails | style.css L2 (`.thumb`) |
| `radius-md` | 10–12px | Inputs, buttons, tabs, player bar | style.css L2 (`input`, `.primary`, `.tabs`, `.player-controls`) |
| `radius-lg` | 13–15px | Story cards, choice cards, notices | style.css L2 (`.story`, `.choice`, `.notice`) |
| `radius-xl` | 18–22px | Camera frame, dialogs | style.css L2 (`.camera`, `dialog`) |
| `radius-pill` | 20–30px | Pills, captions | style.css L2 (`.pill`), L24 |
| `shadow-button` | `0 4px 10px #77524922` | Primary button | style.css L26 |
| `shadow-choice` | `0 2px 0 #ad8c6840` | Choice cards ("pressable" lip) | style.css L30 |
| `shadow-tab` | `0 2px 7px #657b6826` | Selected tab | style.css L40 |
| `shadow-dialog` | `0 20px 80px #0003` | Dialogs | style.css L2 (`dialog`) |

- **Assumption (gap):** Story cards have a border but no shadow in the prototype. Proposal: keep it that way (flat card with a 1px border).

## 7. Iconography

- The brand mark is the storybook logo at `assets/brand/story-app-logo.png`, shown at 42px in the prototype header (style.css L50).
- The heart (❤️) is the emotional accent in approved copy: the empty Bookshelf and The End (PRD §9.4, §9.16). In the prototype, hearts use `rose` (style.css L16).
- **Assumption (gap): icon set.** No doc names one. Proposal: one rounded outline set (for example SF Symbols on iOS, with Material Symbols Rounded on Android and web) in `berry` or `ink`, 24px, always with text labels for primary actions.
- **Assumption (gap): fallback card art.** DR P-04 is open. PRD §9.4 says only "warm fallback ... such as the Reader profile image with a story-type badge." Proposal: a `thumb-book` or `thumb-personal` tinted tile, a serif initial or glyph, and a "Book" or "Personal Story" badge.

## 8. Tone and voice

| Rule | Source |
|---|---|
| Talk about memories, not media management. Never say upload, file, permissions, or database to users. | PRD §3, principle 1 |
| Use simple, warm language with no technical vocabulary. | PRD §3, principle 7 |
| Keep the child at the center. Name them: "Bitsy's Bookshelf", "read to Bitsy". | PRD §3, principle 5; §9.4 |
| Bookshelf tagline: **"Stories from loved ones"** | PRD §9.4 header; README note (supersedes ux-reference screen 15) |
| Reassure; never imply something is lost: "Your Story is still here." | PRD §13 |
| Attribute Readers as "Read by Grandma". | PRD §9.4, §9.16 |
| Use only invented example names (Bitsy, Jack). No real children. | DR, 2026-10-07 entry |

## 9. Key components

### Buttons

| Variant | Spec | Source |
|---|---|---|
| Primary | `berry` fill, white 14/600 text, `radius-md`, padding 15px 12px, full width on phone, `shadow-button` | style.css L2, L26 |
| Secondary | `green` fill, `#354b38` text | style.css L28 |
| Text | Transparent, underlined, `muted`. Tertiary actions only; never the primary or secondary action on a screen such as The End | style.css L2 (`.text-btn`) |
| Focus | 3px outline in `clay`, 4px offset | style.css L2, L47 |

Labels use the PRD's exact copy, for example **+ Add a Story**, **Record a Story**, **Try Again** (PRD §9.4, §9.16).

### Story card (Bookshelf)

- Content (PRD §9.4): book cover when available (never a video thumbnail); title; Reader profile image; "Read by …"; date as secondary information. Newest first.
- Visual: `card` fill with a 1px border, `radius-lg`, 12px padding, and a 55×70 thumbnail with `radius-sm` (style.css L2, L33).
- If a Story's cover is missing, show the fallback art, not a broken card (PRD §13).

### Bookshelf

- Header: "**Bitsy's Bookshelf**" with "*Stories from loved ones*" (PRD §9.4).
- Tabs: **Stories** is the default. Parents also get **Readers**. Use the segmented `green` track with a selected `card` (`#fffaf2`) pill (PRD §9.4; style.css L40).
- A Parent's primary action is **+ Add a Story**. A Reader sees **Your Stories** and **Record a Story** (PRD §9.4).
- **Assumption (gap): landscape layout.** No doc covers Bookshelf in landscape. Proposal: one column with a readable max width (about 600px). Use two columns only if width is at least 600pt.

### Story Player (PRD §9.16)

- Prominent **Play**. Sound never autoplays. Controls are limited to play/pause, seek, volume, and full screen.
- Outside full screen, show the Reader image, Reader name, Story title, and date.
- Player bar: `player-chrome` fill, white controls, `rose` progress accent, `radius-md` (style.css L41–42).
- **Up Next** (another Story on *this* Bookshelf; PRD §7): "Up Next" / *title* / "Read by …". Actions: **Play Next Story** (primary) and **Back to Bookshelf** (secondary).
- **The End**: "The End ❤️" in Lora, large (prototype `.end-art` 64px, style.css L2). Actions: **Watch Again** (primary) and **Back to Bookshelf** (secondary, `green` filled).
- **Error card**: "We couldn't play this Story right now." / "Check your connection and try again." Action: **Try Again**. The rest of the Bookshelf must stay usable (copy: PRD §9.16; rest of Bookshelf usable: PRD §13).
- **Assumption (gap): end-state and error surfaces.** No doc sets their visual treatment. Proposal: a centered `paper` card with `radius-xl` over a dimmed video. The error card uses a `rose` left rule like `.notice` (style.css L37), not alarm red.

### Empty states

| State | Copy and actions | Source |
|---|---|---|
| Parent, empty Bookshelf | "Bitsy's Bookshelf is waiting for its first Story. ❤️" / "Start with a Story of your own, or invite someone special to read to Bitsy." Primary: **Add Your First Story**. Secondary: **Invite Someone to Read to Bitsy** | PRD §9.4 |
| Reader with no Stories | A welcoming, record-first state that shows no other Readers' Stories | PRD §13 |
| Never | A generic "No items" message | PRD §13 |

- **Assumption (gap): Reader empty-state copy.** None is approved. Proposal: "Bitsy would love a Story from you. ❤️" with **Record a Story**. Needs copy review.

## 10. Current app vs spec

Observed in `apps/app` on `master` at the time of writing. This is information only, not part of the spec.

- **Tokens:** `src/constants/theme.ts` is still the Expo starter: black and white or grey, with a dark mode, system fonts, and a 2/4/8/16/24/32/64 scale. None of the palette above is present, and Lora and DM Sans are not loaded.
- **Hard-coded colors:** `story-card.tsx` uses its own fallback tints (`#F6E3C8`, `#F9D9DC`), and the player uses black and white (`story-player.tsx`, `player-buttons.tsx`). These should move to tokens.
- **Brand:** The splash and icon are still Expo blue (`#208AEF`). The storybook logo is not wired in.
- **Matches:** The Bookshelf header tagline, the Up Next, The End ❤️, and error states, and `orientation: "default"` in `app.json` (rotation is not locked).
