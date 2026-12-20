# Storytime — Pastoral Storybook UI Design Blueprint

**Status:** Active visual blueprint for the full UI redesign (2026-12-06).  
**Evolution of:** [Watercolor Garden design language](design-language.md) (selected 2026-10-15).  
**Current brand overrides (2026-12-20):** Sampled directly from [`chair-fabric-reference.jpeg`](../../assets/design/references/chair-fabric-reference.jpeg): Chair Blue (`#1D2C3C`, dark-mode mark `#5C7C99`), Chair Tan (`#BD9B7D`), Warm Weave (`#977657`), and Oatmeal (`#F3EADB`). The current logo is the [two-bird open-book mark](../../apps/app/assets/brand/storytime-icon.svg) (blue bird + tan bird). These override the corresponding older palette values below; the rest of this blueprint remains the visual specification.
**Authority boundary:** Product behavior, permissions, roles, and required copy remain governed by the [MVP product requirements](product-requirements.md) and [decision register](../architecture/decision-register.md). This blueprint is the authoritative **visual, tactile, layout, and component specification** for bringing every screen of `apps/app` into one cohesive aesthetic.  
**Synthetic-data & original-art rule:** All visual plates and screen examples use invented names (`Clover`, `Bram`, `Grandma Mae`, `Grandpa Owen`, `Aunt Clara`) and 100% original pastoral botanical artwork — never real family media, never Beatrix Potter characters, and never copyrighted book illustrations.

---

## Visual Reference Plates

| Plate | Covers |
|---|---|
| [01 — Mood, Materials & Tactile Specimens](blueprint/01-mood-and-materials.jpg) | Rag paper canvas, stitched chair-blue linen CTA, pressed vellum secondary button, recessed parchment input, chair-blue linen-bound storybook cover with tan bird-and-book mark, walnut shelf trim, botanical medallion avatars, and 6-swatch chair-fabric palette (Oatmeal, Chair Blue, Chair Tan, Warm Weave, Walnut, Terracotta Clay). |
| [02 — Welcome, Your Library & Bookshelf](blueprint/02-library-and-bookshelf.jpg) | Pastoral Welcome cover, Parent Your Library with wooden shelf trim and botanical medallions, and Bookshelf with bound-book Story cards. |
| [03 — Story Selection, Record & Draft Review](blueprint/03-record-and-review.jpg) | Choice bookplates (`Read a Book` / `Tell a Personal Story`), mounted watercolor-mat camera viewfinder with domed terracotta shutter, and Draft Review with recessed inputs & moss Bookshelf pills. |
| [04 — Story Player, Readers & Child Settings](blueprint/04-player-readers-settings.jpg) | Warm charcoal twilight Story Player & `The End ❤️` bookplate overlay, Readers management cards & status seals, and Child Settings medallion & calm destructive zone. |

![Mood, Materials and Tactile Specimens](blueprint/01-mood-and-materials.jpg)

---

## 1. Current UI Drift Audit

Before redesigning, this audit captures the exact ways `apps/app` drifted away from a cohesive heirloom-storybook experience as features were added incrementally:

| Drift Area | Current State in `apps/app` | Impact on Feel |
|---|---|---|
| **1. Four separate button & card systems** | [`PlayerButton`](../../apps/app/src/components/player/player-buttons.tsx) (video player buttons reused everywhere), [`ReaderActionButton` / `ReaderCard`](../../apps/app/src/components/readers/readers-ui.tsx), bespoke `Pressable` buttons in [`EmptyBookshelf`](../../apps/app/src/components/bookshelf/empty-bookshelf.tsx), and unstyled white rows in [`ParentSettingsScreen`](../../apps/app/src/components/settings/parent-settings-screen.tsx). | Different radii (`12px` vs `14px` vs `20px`), inconsistent heights, mismatched text sizes, and jarring visual shifts between tabs/routes. |
| **2. Stark `#FFFFFF` & missing gutter on newer screens** | [`ParentSettingsScreen`](../../apps/app/src/components/settings/parent-settings-screen.tsx) uses pure white `#ffffff` rows on `Palette.paper`, `padding: 12` instead of the `24px` phone gutter, no border, and no card elevation. | Newer settings screens look like an unfinished system list instead of part of the storybook. |
| **3. Over-reliance on blush/pink instead of calm greens & browns** | [`Palette`](../../apps/app/src/constants/theme.ts) leans heavily on `blushWash`, `flower`, `rose`, `notice`, and `thumbPersonal` while lacking grounded walnut, chestnut, biscuit-linen, and warm wood tones. | Feels sugary/floral rather than calm, neutral, pastoral woodland & linen. |
| **4. Flat surfaces with zero tactile/skeuomorphic craft** | Cards are flat `#fffdf7` rectangles with a 1px `#e4dac6` border; inputs are flat boxes; buttons have no top highlight, bottom bevel, or physical press-in (only `opacity: 0.7`); no atmospheric watercolor edge washes or subtle paper grain. | Loses the quiet magic of holding a real clothbound children's book. |
| **5. Raw Unicode symbols & cramped fallback covers** | [`BookshelfHeader`](../../apps/app/src/components/bookshelf/bookshelf-header.tsx) renders a raw `⚙` gear glyph; [`StoryCard`](../../apps/app/src/components/bookshelf/story-card.tsx) falls back to `📖` and `👤` emojis and stamps a tight white pill over the bottom 3px of `64×84` covers. | Breaks typographic craft and makes fallback books feel synthetic/technical. |
| **6. Inline auth forms inside `Your Library`** | [`PreviewAccountAccess`](../../apps/app/src/components/auth/preview-account-access.tsx) renders Welcome copy, email input, and sign-out straight inside the main Library scroll view beneath the `Your Library` title. | First-time signed-out arrival feels like a debug panel rather than a serene storybook cover. |
| **7. Unspecified screens** | Only Bookshelf and Record ever had visual mockups; 10 other surfaces (Welcome, Magic-Link Callback, Profile Setup, Library, Story Selection, Draft Review, Story Player end-card, Readers, Invite Reader, Parent/Child Settings, Recently Deleted) were styled ad-hoc. | Every new feature invented its own layout grammar. |

---

## 2. Aesthetic Manifesto — "Pastoral Storybook & Tactile Linen"

### The Emotional Target
Opening Storytime should feel like **lifting a clothbound Beatrix Potter-era picture book off a sunlit oak nursery shelf in the English countryside** — quiet, unhurried, deeply warm, and built to last for decades. Every surface should reassure a grandparent recording their first Story and soothe a parent putting a child to bed.

### Palette Mood
- **Calm, neutral, warm:** Unbleached cotton rag paper, cream vellum, and warm oat/linen neutrals carry 80% of every screen.
- **Botanical greens:** Deep hedgerow pine (`#334532`), pressed moss (`#4E6647`), soft meadow sage (`#E3EBDA`), and delicate fern linework (`#637859`) anchor actions, headings, and living foliage.
- **Earthy browns:** Walnut ink (`#2F2922`), espresso bark (`#433A30`), driftwood muted prose (`#675C4E`), chestnut bookbinding (`#78553F`), and warm walnut shelf trim (`#B89E7E` / `#8A6D4F`) replace harsh grays and excess pinks.
- **Restrained clay accent:** Warm terracotta clay (`#B3574E`) appears **only** on the tactile Record shutter and quiet error/destructive states — never as a loud marketing color.

### The Five Tactile Craft Rules (Tasteful Skeuomorphism)
Skeuomorphism here is **whisper-quiet and material-honest** — inspired by fine stationery, linen bookbinding, and matte watercolor prints, never glossy plastic or heavy bevels.

1. **Rag-Paper Atmospheric Canvas (`PaperScreen`):**
   - Base fill is warm rag parchment (`#F4EFE4`), slightly richer than raised ivory cards (`#FFFDF8`) so cards separate naturally without heavy drop shadows.
   - A whisper-subtle paper grain overlay (2–3% warm opacity on web via inline SVG data URI; delicate tint on native) plus ultra-soft watercolor corner washes (`sageWash` `#C5D4B8` at 16–22% opacity top-left, `biscuitWash` `#E6D8C0` at 18–24% opacity bottom-right) give quiet depth.
   - Original botanical pen-and-watercolor corner sprigs sit strictly in outer margins with `pointerEvents="none"` and never collide with text or interactive controls.
2. **Letterpress Bookplate Cards (`BookplateCard`):**
   - Warm ivory paper stock (`#FFFDF8`) with `18–20px` organic corners, `1px` hairline border (`#E2D7C3`), a `1px` inner top highlight (`rgba(255, 255, 255, 0.90)`), a `1.5px` warm parchment underside lip (`borderBottomColor: #D5C7AE`), and a soft walnut-tinted elevation shadow (`rgba(47, 41, 34, 0.08)`).
   - Never use pure `#FFFFFF` or cool gray shadows (`#000000` opacity drops) on paper screens.
3. **Miniature Clothbound Books (`BookCoverFrame`):**
   - Story thumbnails (`72×96`, 3:4 portrait aspect ratio) are framed like real miniature hardcovers: a subtle `3px` vertical spine crease along the left edge (`rgba(47, 41, 34, 0.14)` groove beside a `1px` `rgba(255, 255, 255, 0.35)` highlight), rounded right corners (`10px`) with slightly tighter left spine corners (`4px`), and a grounded book shadow.
   - Missing covers render an original moss-linen (Book) or chestnut-biscuit (Personal Story) clothbound cover with delicate botanical motif — never raw emojis and never a cramped white pill stamped over the bottom edge.
4. **Tactile Linen & Vellum Controls (`LinenButton`, `InsetField`, `RecordShutter`):**
   - **Primary (`moss`):** Vertical soft gradient (`#587150` → `#495F42`), `1px` top inner sheen (`rgba(255, 255, 255, 0.20)`), subtle inset dashed-or-hairline stitched rim (`rgba(255, 253, 248, 0.18)` on hero pills), deep moss outer edge (`#394D34`), and warm drop shadow. Pressing translates down `1px`, shifts to `#3D5237`, and tightens the shadow — no generic `opacity: 0.7` fade-out.
   - **Secondary (`vellum`):** Heavy cardstock fill (`#F0E9DA`), warm bevel border (`#CDBBA0`), `1px` ivory top lip (`rgba(255, 255, 255, 0.75)`), bottom edge `#BBA789`, deep pine/walnut ink (`#334532`).
   - **Recessed Paper Inputs (`InsetField`):** Sunken parchment well (`#ECE5D5`) with subtle top inner border shadow (`borderTopColor: #CFC2AA`, `borderColor: #D8CCB5`) so typing feels like writing on recessed stationery; active focus rings cleanly in moss (`#4E6647`, `2px`).
   - **Domed Record Shutter (`RecordShutter`):** A `72×72` porcelain-bevel outer ring (`#FFFDF8` with `#D6C8B2` edge and soft shadow) cradling a softly shaded terracotta-clay dome (`#C1655B` → `#A34B43`) that morphs into a warm ivory-rimmed stop square while recording.
5. **Warm Walnut Shelf Motif (`ShelfLedge`):**
   - Used sparingly on **Your Library** (anchoring each child's Bookshelf card) and optional section dividers: a slender `6px` warm walnut wood ledge (`#9D7F5F` → `#7C6045` subtle grain gradient, `1px` sunlit top lip `#C4AA8B`, grounded under-shadow) that makes `Your Library` genuinely feel like a wooden nursery bookshelf.

### Strictly Avoid
- Pure white `#FFFFFF` cards on cream screens, cold blue/slate grays, neon/saturated greens, or bright red recording alerts.
- Heavy 2010 glossy glass gradients, noisy wood-grain backgrounds behind body text, or decorative illustrations overlapping copy/controls.
- Mixing flat Material/iOS system rows alongside storybook cards.
- Depicting or imitating copyrighted Beatrix Potter characters or third-party picture-book art.

---

## 3. Color & Material Token System

All foreground/background pairings below are verified against **WCAG 2.2 AA** (`>= 4.5:1` normal text, `>= 3.0:1` large text and UI components). Machine-readable tokens live in [`design-tokens.json`](design-tokens.json) under `pastoralBlueprint`.

### 3.1 Surfaces & Paper Layers

| Token | Value | Role |
|---|---|---|
| `parchment` (`page`) | `#F4EFE4` | Root screen canvas (unbleached rag paper) |
| `vellum` (`paper`) | `#F9F5EC` | Top navigation chrome, sheets, gentle grouped surfaces |
| `card` | `#FFFDF8` | Raised bookplate cards, modals, overlays |
| `linenInset` | `#ECE5D5` | Recessed text inputs, search bars, inactive pills, quiet secondary wells |
| `vellumButton` | `#EFE8D9` | Pressed vellum secondary button face |
| `hairline` (`cardBorder`) | `#E2D7C3` | `1px` card outlines and fine stationery rules |
| `bevelEdge` | `#D5C7AE` | `1.5px` bottom paper-edge bevel on cards & vellum controls |
| `bevelStrong` | `#BBA789` | Secondary button bottom lip & active card wood border |
| `shelfWoodLight` | `#AD9170` | Top highlight of walnut bookshelf ledge |
| `shelfWood` | `#8A6D4F` | Primary warm walnut wood trim & bookshelf ledge |
| `shelfWoodDark` | `#695038` | Under-edge of walnut bookshelf ledge |

### 3.2 Warm Brown & Neutral Inks

| Token | Value | Contrast (on `#FFFDF8` / `#F4EFE4`) | Role |
|---|---|---|---|
| `inkStrong` | `#2F2922` | `14.14:1` / `12.53:1` | High-emphasis walnut ink (labels, input text, numerals) |
| `ink` | `#433A30` | `10.95:1` / `9.71:1` | Primary espresso-bark body copy |
| `muted` | `#675C4E` | `6.42:1` / `5.69:1` | Driftwood secondary metadata, dates, helper lines, counters |
| `chestnut` | `#78553F` | `6.52:1` / `5.78:1` | Warm bookbinding accent, Personal Story ink, active wood-toned links |
| `biscuitTint` | `#EDE2CE` | `5.16:1` with `chestnut` | Personal Story pill badge, Pending status seal, warm cover backdrop |
| `brass` | `#A4844F` | Decorative / large UI | Subtle gilded divider dots, portrait medallion ring, star/laurel highlights |

### 3.3 Pastoral Botanical Greens

| Token | Value | Contrast | Role |
|---|---|---|---|
| `leaf` | `#334532` | `10.14:1` on `card`, `8.99:1` on `parchment` | Deep pine Cormorant Garamond headings & Story titles |
| `mossTop` | `#587150` | `5.31:1` with `#FFFDF8` | Top stop of primary tactile button gradient |
| `moss` (`sageButton`) | `#4E6647` | `6.23:1` with `#FFFDF8` | Solid fallback & base fill of primary CTA; focus ring (`5.05:1` on `linenInset`) |
| `mossBottom` | `#43593D` | `7.36:1` with `#FFFDF8` | Bottom stop of primary tactile button gradient |
| `mossPressed` | `#3D5237` | `8.40:1` with `#FFFDF8` | Pressed primary CTA fill |
| `mossBorder` | `#384C33` | — | `1px` crisp rim on primary CTA |
| `sage` | `#6E8465` | `3.17:1` (`#788C6F` border) | Active checkboxes, subtle botanical accents, Book cover cloth |
| `meadowTint` | `#E3EBDA` | `8.37:1` with `meadowInk` | Active status pill (`Active`), Book badge, subtle positive surface |
| `meadowInk` | `#314630` | `8.37:1` on `meadowTint` | Text inside meadow pills & badges |
| `leafLine` | `#637859` | Decorative | Botanical pen-and-ink stem and leaf linework |

### 3.4 Decorative Watercolor Washes (Never Used for Text or Controls)

| Token | Value | Opacity | Role |
|---|---|---|---|
| `sageWash` | `#C5D4B8` | `0.18–0.24` | Soft ambient top-left foliage wash |
| `biscuitWash` | `#E6D8C0` | `0.20–0.26` | Soft ambient warm linen/meadow wash |
| `ochreWash` | `#E8D6A8` | `0.16–0.22` | Sunlit window wash inside Reading Nook / Book cover art |
| `clayWash` | `#EBD7CE` | `0.18–0.22` | Gentle hearth warmth on Personal Story art only |

### 3.5 Quiet Semantic & Media Chrome Tokens

| Token | Value | Contrast | Role |
|---|---|---|---|
| `recordBerryTop` | `#C1655B` | `4.17:1` (`#B3574E` on `parchment`) | Top shading of domed Record shutter |
| `recordBerry` | `#B3574E` | `4.17:1` on `parchment` (UI `>= 3:1`) | Record shutter center & REC dot |
| `recordBerryRim` | `#8C4038` | — | Bottom bevel rim of domed Record shutter |
| `errorTint` | `#F3E2DC` | `6.81:1` with `errorInk` | Error banners & destructive secondary buttons |
| `errorRule` | `#B67A72` | — | `1px` warm clay border on error banners / destructive buttons |
| `errorInk` | `#7D3637` | `6.81:1` on `errorTint`, `8.42:1` on `card` | Error text & destructive actions |
| `playerChrome` | `#2B2620` | `13.78:1` with `vellum` `#F9F5EC` | Cozy warm-charcoal Story Player theatre backdrop |
| `playerPanel` | `rgba(43, 38, 32, 0.84)` | — | Translucent walnut-charcoal pill (`REC 00:00 / 30:00`, video scrim) |
| `scrim` | `rgba(47, 41, 34, 0.56)` | — | Warm walnut dialog backdrop |

### 3.6 Elevation, Shadows & Press Physics

| Elevation | Use | Native Shadow / Web `boxShadow` | Border & Bevel |
|---|---|---|---|
| **Level 0 — Recessed (`inset`)** | `InsetField`, search bar, quiet wells | Web: `inset 0 2px 4px rgba(47, 41, 34, 0.08), 0 1px 0 rgba(255, 253, 248, 0.8)` | `1px` `#D8CCB5`, `borderTopColor: #C8B99F` |
| **Level 1 — Bookplate (`card`)** | `BookplateCard`, Story cards, Reader rows, Settings cards | `shadowColor: #2F2922`, `offset: (0, 3)`, `opacity: 0.08`, `radius: 10`, `elevation: 2` | `1px` `#E2D7C3`, `borderBottomWidth: 1.5`, `borderBottomColor: #D5C7AE` |
| **Level 2 — Tactile Button (`button`)** | Primary moss CTA, pressed vellum CTA, miniature books | `shadowColor: #2F2922`, `offset: (0, 4)`, `opacity: 0.14`, `radius: 10`, `elevation: 4` | Top `1px` highlight + `1px` outer rim + `1.5px` deeper bottom rim |
| **Level 3 — Floating / End Card (`floating`)** | Floating bottom CTA bar, Story Player `The End` bookplate, dialogs | `shadowColor: #2F2922`, `offset: (0, 12)`, `opacity: 0.18`, `radius: 28`, `elevation: 10` | `1px` `#DDD0BA` |
| **Pressed State** | Any tactile button or card | `transform: [{ translateY: 1 }]`, shadow radius halved, fill shifts to pressed token | Never use washed-out `opacity: 0.7` on filled buttons |

---

## 4. Typography, Hierarchy & Spacing

Fonts are already bundled via `@expo-google-fonts/cormorant-garamond` and `@expo-google-fonts/lora` (never fetched at runtime; web falls back to `Georgia, serif`).

### 4.1 Type Scale

| Role | Font Family | Size / Line Height | Tracking | Color | Use |
|---|---|---|---|---|---|
| `heroDisplay` | `CormorantGaramond_600SemiBold` | `38 / 44` | `-0.3px` | `leaf` | Welcome cover title (`Storytime`) |
| `screenTitle` | `CormorantGaramond_600SemiBold` | `32 / 38` | `-0.2px` | `leaf` | Primary screen headers (`Your Library`, `Clover’s Bookshelf`, `Record a Story`) |
| `sectionTitle` | `CormorantGaramond_600SemiBold` | `24 / 30` | `-0.1px` | `leaf` | Child section headers, `Recently Deleted`, modal headings, `The End ❤️` |
| `cardTitle` | `CormorantGaramond_600SemiBold` | `20 / 26` | `0` | `leaf` | Story titles on Bookshelf cards, Bookshelf card names, choice card titles |
| `tagline` | `Lora_500Medium_Italic` | `15 / 24` | `0` | `muted` | Gentle serif italic subtitles (`Stories from loved ones`, `Stories can be up to 30 minutes.`) |
| `body` | `Lora_400Regular` | `16 / 25` | `0` | `ink` | Standard prose, empty-state descriptions, reader notes |
| `bodyMedium` | `Lora_500Medium` | `15 / 22` | `0` | `inkStrong` | Reader names, settings row labels, form values |
| `buttonLabel` | `Lora_600SemiBold` | `15 / 20` | `0.2px` | `card` / `leaf` | Primary & secondary tactile button labels (upgraded from cramped `14px`) |
| `meta` | `Lora_400Regular` | `13.5 / 19` | `0` | `muted` | `Read by …`, dates, counts (`4 Stories · 3 Readers`), helper captions |
| `pill` | `Lora_600SemiBold` | `13 / 16` | `0.2px` | `meadowInk` / `chestnut` | Status seals (`Active`, `Pending`, `Personal Story`, `Book`) — never below `13px` |

### 4.2 Layout & Spacing Rhythm
- **Base grid:** `4px` (`xs: 4`, `sm: 8`, `md: 12`, `lg: 16`, `xl: 24`, `xxl: 32`, `xxxl: 48`).
- **Universal phone gutter:** **`24px` (`SpacingScale.gutter`) on EVERY screen** — including Settings, Child Settings, Readers, Invite Reader, Auth, and Review (fixing the `12px` drift in `ParentSettingsScreen`).
- **Max reading measure:** `560px` centered on wide web/landscape viewports (`BookshelfMaxWidth`), keeping one generous, serene column in both portrait and landscape with vertical scroll (never clipping).
- **Card vertical cadence:** `14px` gap between sibling Story/Reader/Settings cards; `24–28px` between distinct sections.
- **Touch targets:** Minimum `44pt` on iOS/web and `48dp` on Android for every pressable, icon button, and quiet text link.
- **Dynamic Type:** Respect system font scaling (`allowFontScaling` default true); never truncate Story titles or button labels to a single clipped line.

---

## 5. Unified Primitive Component Library

The redesign replaces the 4 fragmented component layers with **one shared primitive kit** under `apps/app/src/components/ui/`:

| Primitive | Replaces | Visual & Tactile Spec |
|---|---|---|
| **`PaperScreen`** | Ad-hoc `SafeAreaView` + `ScrollView` + `ReadersPage` wrappers | Full-bleed `#F4EFE4` rag-paper canvas, subtle edge watercolor washes (`topSprig` / `ambientWash` optional props), consistent `24px` horizontal gutter, centered `560px` max column, safe-area padding, optional sticky translucent-vellum bottom CTA tray. |
| **`PastoralHeader`** | `BookshelfHeader`, `ReaderPageHeading`, raw `ThemedText` headers | Unified screen header: optional left botanical-line action (e.g., Settings), centered/left `screenTitle`, optional `tagline` in `Lora Italic`, and a tucked corner botanical sprig (`GardenArtwork`). |
| **`BookplateCard`** | Inline card styles in `StoryCard`, `LibraryScreen`, `ReaderCard`, `ParentSettingsScreen` | Raised `#FFFDF8` card (`borderRadius: 20`, `1px` `#E2D7C3` border, `1.5px` `#D5C7AE` bottom bevel, Level 1 warm shadow, `16px`–`20px` internal padding). Optional `interactive` prop adds `translateY: 1` press physics. |
| **`LinenButton` & `LinenLinkButton`** | `PlayerButton`, `ReaderActionButton`, bespoke `EmptyBookshelf` buttons | Five canonical variants, `minHeight: 48` (primary/secondary) or `44` (compact/tertiary), `borderRadius: 16` (or `pill: 999` for hero floating CTAs):<br>• `primary` — stitched/gradient moss linen (`#587150` → `#43593D`, ivory text, subtle inner stitch/sheen)<br>• `secondary` — pressed vellum cardstock (`#EFE8D9`, `#CDBBA0` border, `#334532` text)<br>• `meadow` — soft sage-tinted action (`#E3EBDA`, `#314630` text)<br>• `quiet` — underlined driftwood/chestnut serif text action (`minHeight: 44`)<br>• `destructive` — warm clay wash (`#F3E2DC`, `#B67A72` border, `#7D3637` text) + `destructiveQuiet` underlined link. |
| **`InsetField`** | Duplicated `TextInput` styles in `preview-account-access`, `draft-review`, `readers-ui`, `settings` | Recessed `#ECE5D5` paper well (`borderRadius: 14`, top inner bevel `#C8B99F`, `minHeight: 48`, `16px` Lora text, `muted` placeholder), `2px` `#4E6647` moss focus border, optional right-aligned character counter & helper line. |
| **`BookCoverFrame`** | `StoryCover` inside `story-card.tsx` | `72×96` miniature bound book (`borderTopLeftRadius: 4`, `borderBottomLeftRadius: 4`, `borderTopRightRadius: 10`, `borderBottomRightRadius: 10`), `3px` left spine groove + specular edge, grounded book shadow. Displays real book cover art when present; otherwise renders clean moss-cloth (Book + Cormorant monogram) or chestnut-cloth (Personal Story + cream heart & sprig) artwork — zero overlaid white label bar, zero emojis. |
| **`StatusSeal`** | `statusPill` variants in `readers-ui.tsx`, fallback badges | Softly rounded `999px` cardstock seal (`minHeight: 28`, `paddingHorizontal: 12`, `13px` Lora SemiBold): `active` (`meadowTint`/`meadowInk`), `pending` (`biscuitTint`/`chestnut`), `personal` (`biscuitTint`/`chestnut`), `book` (`meadowTint`/`meadowInk`), `warning` (`errorTint`/`errorInk`). |
| **`BotanicalMedallion`** | `ChildAvatar`, `FamilyAvatarMark`, `ReaderAvatar` | Circular framed portrait/botanical emblem (`1.5px` `#BFA98A` antique-brass/walnut ring + `1px` inner ivory mat). Uses crisp SVG botanical emblems (fern, wildflower, songbird, open book) or initial monogram in Cormorant Garamond — never raw emoji glyphs. |
| **`ShelfLedge`** | *(New)* | Slender `6px` warm walnut horizontal trim bar beneath Bookshelf cards on `Your Library`, giving tactile physical grounding. |
| **`NoticeBanner`** | `protectionCard`, `ReaderNotice`, inline error text | Softly tinted letterpress callout (`16px` radius, `3px` left accent bar in `sage`, `chestnut`, or `errorRule`, calm serif prose, integrated action slot). |
| **`BotanicalIcon`** | Raw Unicode `⚙`, `📖`, `👤`, `←` | Unified `1.5px`-stroke rounded-cap custom SVG icon set (gear/cog, back arrow, plus, book, heart-lantern, camera flip, mic, pause, check, link, trash/restore) drawn in `leaf`, `moss`, or `chestnut`. |

---

## 6. Screen-by-Screen Blueprint (All 12 Surfaces)

### 6.1 Welcome & Sign-In (`index.tsx` signed-out + `PreviewAccountAccess`)

![Welcome, Your Library and Bookshelf](blueprint/02-library-and-bookshelf.jpg)

- **Canvas:** Full-bleed `PaperScreen` (`#F4EFE4`) with delicate top-left and bottom-left fern sprigs and ultra-soft sage/biscuit washes.
- **Welcome Cover State:** Centered editorial book-cover composition — **no `Your Library` header above it when signed out!**
  1. Centered original watercolor emblem (open clothbound book with botanical sprig — echoing the app icon teacup/storybook warmth).
  2. `heroDisplay` title: **Storytime** (`38px` Cormorant SemiBold, `#334532`).
  3. Warm `body` subtitle: *“Stories from the people who love them.”* + supporting line *“Fill a Bookshelf with Stories from family and friends, wherever they are.”*
  4. Generous breathing room, followed by stacked full-width tactile buttons: `LinenButton (primary)` **Create an Account** and `LinenButton (secondary)` **Log In**.
- **Email Magic-Link Step (`create` / `login`):** Transitions cleanly into a single `BookplateCard` centered on parchment with heading (*Create an Account* / *Log In*), calm helper copy (*“We’ll email you a link to sign in.”*), one `InsetField` for Email, `LinenButton (primary)` **Send sign-in link**, and quiet underlined toggle + Back links below. Confirmation (*“Check your email for a sign-in link.”*) renders inside a soft `meadowTint` `NoticeBanner`.
- **Signed-In Account Strip:** Moves out of the main Library canvas into **Parent Settings** (and a subtle quiet account pill/header trigger for Readers), so `Your Library` stays uncluttered and calm! *(Preserve existing `testID` hooks during redesign.)*

### 6.2 Magic-Link & Invitation Callback (`/auth/callback`)
- Centered `BookplateCard` on `PaperScreen` with corner botanical sprig.
- **Loading / Exchanging:** Gentle botanical open-book emblem + calm single-line status (*“Signing you in…”*).
- **Invitation Arrival:** Displays inviter greeting, child's `BotanicalMedallion` (when valid link preview), clear `BookplateCard` framing, `LinenButton (primary)` **Accept Invitation**, and quiet `LinenButton (quiet)` **Decline**.
- **Error / Expired:** Warm `NoticeBanner` (`errorTint` or `biscuitTint`) with calm recovery action (`Back to Your Library` or `Request a new link`).

### 6.3 Parent Profile Setup & Add a Child (`ProfileSetupCard`, `/child/new`)
- `PaperScreen` with generous vertical breathing room and a single `BookplateCard` form.
- Friendly `sectionTitle` heading, `InsetField` for name, and a **4-up tactile medallion picker** (`BotanicalMedallion` choices: Fern, Wildflower, Songbird, Open Book, plus Initials) where the selected medallion lifts with a `2px` moss ring and soft check dot.
- Primary `LinenButton (primary)` at the bottom of the card.

### 6.4 Your Library (`/` & `/library`)
- **Header:** `PastoralHeader` with **Your Library** (`screenTitle`), *Stories from loved ones* (`tagline`, Parent view only), and a clean `BotanicalIcon` Settings button in the top-right (Parents) or quiet Account button (Readers) so `PreviewAccountAccess` no longer clutters the top of the screen.
- **Parent View — Child Bookshelf Cards:**
  - Each child renders as a warm parchment-cream `BookplateCard` (`#FAF4E6` / `#FFFDF8` subtly textured) resting cleanly atop a **`ShelfLedge`** walnut wood bar!
  - Inside: child's `BotanicalMedallion` (`52px`, framed in antique brass/walnut ring), `cardTitle` (`Clover’s Bookshelf`), and `meta` (`4 Stories · 3 Readers`), plus a delicate right chevron (`BotanicalIcon`).
- **Reader View — Grouped by Child:**
  - Each child section opens with a `sectionTitle` (`Stories for Clover` — omitting Parent tagline per PRD) over a whisper-thin `hairline` rule, followed by their `StoryCard` list (omitting `Read by …` per PRD).
- **Primary Action:** Floating pill `LinenButton (primary, pill)` **`+ Record a Story`** anchored cleanly above the bottom safe area over a subtle rag-paper gradient fade (never obscuring the last card).
- **Recently Deleted Section (when present):** Separated by a gentle spacing break (`32px`) and `sectionTitle` **Recently Deleted**; each deleted Story sits in a slightly quieter `#F9F5EC` `BookplateCard` showing title, `X days left` in `muted`, and a compact `LinenButton (secondary)` **Restore**.
- **Empty Library:** Centered `BookplateCard` featuring the original `GardenArtwork (storybook)` illustration, warm PRD copy, and `LinenButton (primary)` **Add a Child**.

### 6.5 Child's Bookshelf (`/bookshelf/[id]`)
- **Navigation Bar:** Seamless `#F4EFE4` / `#F9F5EC` header with custom `BotanicalIcon` back arrow + `Your Library` label in `moss` (`#4E6647`) — no harsh hairline divider.
- **Header:** `PastoralHeader` with top-left `BotanicalIcon` Settings button (Parent only, replacing raw `⚙`), child's `BotanicalMedallion` (`48px`), tucked top-right botanical sprig, **Clover’s Bookshelf** (`screenTitle`), and *Stories from loved ones* (`tagline`, Parent only).
- **Parent Quick Action Bar (subtle, below header):** When Readers is enabled, a compact pressed-vellum `LinenButton (secondary)` **Readers** (with count badge) sits quietly beside the header or above the shelf without competing with the Story cards.
- **Story Cards (`StoryCard`):**
  - `BookplateCard` (`interactive`) with `14px` internal padding and `14px` gap between left `BookCoverFrame` (`72×96`) and right metadata column.
  - Right column:
    1. `cardTitle` (`20px` Cormorant SemiBold, `#334532`, wraps cleanly up to 3 lines).
    2. Optional `StatusSeal` (`Personal Story` in `biscuitTint`/`chestnut`, shown cleanly below title on Personal Stories instead of stamped over the cover!).
    3. Parent view: `22px` `BotanicalMedallion` + `Read by Grandma Mae` (`meta`, `13.5px`). (Omitted in Reader view per PRD.)
    4. Story date (`Jun 18, 2026`, `meta` in `muted`).
- **Empty Bookshelf:** Centered generous `BookplateCard` with `GardenArtwork (storybook)`, warm PRD copy (*“Clover’s Bookshelf is waiting for its first Story. ❤️”*), `LinenButton (primary)` **Add Your First Story**, and `LinenButton (secondary)` **Invite Someone to Read to Clover**.
- **Draft / Recovery / Protection Notices:** Styled consistently with `NoticeBanner` (warm biscuit/sage border for active unsent drafts & 3-day/7-day A-06 reminders; soft clay border for interrupted take recovery), never stacking mismatched raw boxes.

### 6.6 Story Selection (`/record` — Step 1)

![Story Selection, Record and Draft Review](blueprint/03-record-and-review.jpg)

- **Type Choice:** `screenTitle` **What would you like to share?** over two generous, tactile `BookplateCard` choice cards (equal visual weight, `24px` padding, subtle inner hairline frame like an antique bookplate):
  1. **Read a Book** — original open-book watercolor vignette + calm 1-line subtitle.
  2. **Tell a Personal Story** — original warm hearth-lantern & heart-sprig vignette + calm 1-line subtitle.
- **Curated Book Picker:** `InsetField` search bar with subtle magnifying-glass `BotanicalIcon`, scrollable `BookplateCard` list of public-domain books (each with `BookCoverFrame`, title, and author), moss selection ring on chosen book, sticky bottom `LinenButton (primary)` **Continue**, and a quiet **Enter a different book** link below.
- **Personal Story Prompts:** Softly indented prompt `BookplateCard` pills (*“Something that made you smile today”*, *“A story about when you were little”*, *“A message for a hard day”*) that toggle with a moss border + check mark, plus **Continue without a prompt**.

### 6.7 Record a Story (`/record` — Camera Capture)
- **Header:** Compact `PastoralHeader` (`Record a Story` + italic *Stories can be up to 30 minutes.*) so the camera viewfinder dominates the screen calmly.
- **Mounted Viewfinder Frame:** Large softly rounded rectangle (`borderRadius: 28`) set inside a `6px` cream watercolor-mat border (`#FFFDF8`) with a `1px` warm bevel (`#D5C7AE`) and soft shadow — framing the live camera like an heirloom portrait window!
  - Top-left overlay pill inside frame: warm charcoal `playerPanel` pill showing terracotta dot + monospace-tabular `REC 00:00 / 30:00` (and gentle `Paused` state when paused).
  - Top-right inside frame: circular `44pt` translucent walnut camera-flip button (`BotanicalIcon`).
- **Controls Zone (below frame):**
  - Centered **`RecordShutter`** (`72×72` porcelain ring + domed terracotta clay center) with calm label (`Tap to start` / `Pause` / `Resume`) and, once recording starts, flanking pressed-vellum `Finish` (`moss` check) and quiet `Discard` buttons.
  - Below controls: soft `BookplateCard` reassurance bar (`padding: 12px 16px`, subtle leaf medallion) reading *“Your Story is saved on this phone.”*
  - Dev/synthetic sample shortcut (`Use sample clip`) stays as a quiet underlined `LinenButton (quiet)` below the shutter.
- **Landscape Support:** Reflows smoothly into a balanced side-by-side layout (mounted viewfinder left, shutter + status right) inside a single scrollable frame so controls are never clipped.

### 6.8 Draft Review & Bookshelf Picker (`/record` — Review Step)
- **Header:** `PastoralHeader` (**Review your Story**).
- **Framed Video Preview:** `16:9` (or natural aspect) video player mounted inside a `6px` ivory mat frame (`borderRadius: 20`) with soft walnut shadow.
- **Metadata Form (`BookplateCard` or clean stacked `InsetField`s):**
  - `InsetField` for **Story title (optional)** + right-aligned muted character counter (`0/120`).
  - Multiline `InsetField` for **Note to [Child] (optional)** + calm helper copy (*“Anyone who can watch this Story on this Bookshelf will see this note.”*) + character counter.
- **Bookshelf Picker (Multi-shelf):** Selectable tactile pill chips (`borderRadius: 999`, `minHeight: 44`) — selected chips fill in `moss` (`#4E6647`) with ivory check mark + label; unselected chips sit in `linenInset` (`#ECE5D5`) with `ink` text and `#CFC2AA` border.
- **Upload & Submission Footer:**
  - `LinenButton (primary)` **Add to Bookshelf** (during upload: honest A-06 `NoticeBanner` *“Keep the app open while we add your Story.”* with gentle sage progress indicator).
  - Quiet row below: `LinenButton (secondary)` **Record Again** + `LinenButton (quiet)` **Discard**.

### 6.9 Story Player (`/story/[id]`)

![Story Player, Readers and Child Settings](blueprint/04-player-readers-settings.jpg)

- **Atmosphere:** Switches deliberately to a **cozy warm-charcoal walnut theatre (`#2B2620`)** — never harsh `#000000` — so the Story video feels like firelight in a quiet wooden reading room.
- **Header Chrome:** Back button (`← Bookshelf` or `← Your Library`) in warm ivory (`#F9F5EC`) on `#2B2620`.
- **Below Video (Scrollable Info Strip on `#2B2620` or warm deep espresso `#352F28` card):**
  - Story title in warm ivory `CormorantGaramond_600SemiBold` (`24px`), `Read by …` + date in warm oat `#CFC5B4`.
  - If a local listener note exists, rendered on a subtle tucked vellum note slip (`#FAF5EA` card with `#433A30` Lora Italic prose) so the note feels like a handwritten bookmark tucked inside the story!
  - Owner/Parent quiet actions (Edit Title, Remove from Bookshelf / Delete Story) sit calmly below as quiet warm-oat text buttons.
- **End-of-Story & Up Next Overlay:**
  - Centered translucent vellum bookplate (`rgba(250, 245, 234, 0.94)`, `borderRadius: 24`, subtle brass-brown border, Level 3 shadow) displaying **`The End ❤️`** in `CormorantGaramond_600SemiBold` (`30px`, `#334532`) above a delicate botanical laurel flourish.
  - Below the card: stacked `LinenButton (primary)` **Play Next Story** (when Up Next exists), `LinenButton (secondary)` **Watch Again** (warm ivory stock), and `LinenButton (quiet)` **Back to Bookshelf** (warm oat underline).
- **Playback Failure:** Same calm vellum bookplate card with exact PRD copy (*“We couldn’t play this Story right now.”*) and `LinenButton (primary)` **Try Again**.

### 6.10 Readers & Invite a Reader (`/bookshelf/[id]/readers`, `/bookshelf/[id]/readers/invite`)
- **Readers Screen:**
  - `PaperScreen` with centered botanical sprig above `screenTitle` **Readers for [Child]**.
  - Each Reader sits in a clean `BookplateCard`: `BotanicalMedallion` + `bodyMedium` name (+ muted email when pending) on the left, **one single `StatusSeal`** on the right (`Active` in `meadowTint`, `Pending` in `biscuitTint`, `Expired`/`Removed` in `errorTint`).
  - Secondary actions (`Resend`, `Cancel`, `Remove`) sit cleanly on a quiet action row inside the card (`LinenButton (quiet)` / `destructiveQuiet`), never crowding the status pill.
  - Primary CTA below: `LinenButton (primary)` **Invite a Reader**.
- **Invite Reader Screen:**
  - Single `BookplateCard` containing `InsetField`s for Reader name and email, selectable moss-pill Bookshelf checkboxes (multi-child invite), a soft `meadowTint` preview card showing what the email will say (without child names per privacy rule), and `LinenButton (primary)` **Send Invitation**.

### 6.11 Parent Settings & Child Settings (`/settings`, `/settings/child/[id]`)
- **Parent Settings:**
  - Replaces the current stark-white `#ffffff` list with `PaperScreen` (`24px` gutter) + `PastoralHeader` (**Parent Settings** / *The children in your Library.*).
  - Account section at top (subtle `BookplateCard` showing signed-in name, `BotanicalMedallion`, and `LinenButton (secondary)` **Sign out**).
  - Children list: warm `BookplateCard (interactive)` rows with `44px` `BotanicalMedallion`, `cardTitle` child name, and delicate right chevron `BotanicalIcon`.
  - Bottom CTA: `LinenButton (primary)` **`+ Add a Child`**.
- **Child Settings:**
  - Centered **`88px` `BotanicalMedallion`** (or circular cropped child photo) framed in a double antique-brass & ivory ring, with a quiet underlined **Change photo** action right beneath it.
  - `InsetField` for Child's Name + compact save button when dirty.
  - Dedicated `BookplateCard` for **Share an invite link** (*“Create a private link to invite someone to read to [Child].”*) with `LinenButton (secondary)` **Create Invite Link** (and copy/share controls once created).
  - Calm bottom destructive zone separated by `32px` whitespace: muted `LinenButton (destructive)` **Remove Child** (never bright red, always triggers named confirmation).

---

## 7. Illustration, Iconography & Motion Grammar

### Original Botanical Artwork (`GardenArtwork`)
- Keep all artwork 100% original vector/watercolor assets in `apps/app/src/components/garden/`.
- Evolve [`garden-artwork.tsx`](../../apps/app/src/components/garden/garden-artwork.tsx) from flat filled ellipses toward **delicate pen-and-ink botanical linework** (`#637859` stems, `#78553F` branch accents, translucent `#C5D4B8` & `#E6D8C0` washes):
  - `sprig-corner`: graceful fern/olive sprig tucked cleanly into top-right or bottom-left corners.
  - `storybook`: open linen-bound book with sprouting botanical sprig (used on Welcome & Empty Bookshelf).
  - `choice-book` & `choice-lantern`: crisp vignette illustrations for `Read a Book` and `Tell a Personal Story`.
  - `laurel`: delicate symmetrical leaf flourish for the Story Player `The End ❤️` bookplate.
  - `medallions`: 4 original botanical medallions (`fern`, `wildflower`, `songbird`, `open-book`) replacing raw Unicode avatar symbols.

### Motion & Haptics ("Unhurried Storybook")
- **Tactile press:** `100ms` ease-out `translateY: 1` + shadow tighten paired with `hapticLightImpact()` on primary/secondary buttons.
- **Screen transitions:** Gentle native stack push/fade (`260ms`, no bouncy springs or flashy zooms).
- **Record shutter morph:** Smooth `180ms` radius morph from circle (`36px`) to rounded stop square (`10px`) paired with `hapticSuccess()` on save.
- **Reduced motion:** Honor `AccessibilityInfo.isReduceMotionEnabled()` — disable ambient float/scale transitions while keeping instant clarity.

---

## 8. Redesign Execution Roadmap

When we implement this blueprint in `apps/app`, execute in **4 clean, low-risk phases** (keeping all existing `testID` contracts, `check:row-mapping`, `check:copy-typography`, `check:dev-login`, and Playwright E2E selectors green at every step):

1. **Phase 1 — Design Tokens & Unified Primitives:**
   - Update [`apps/app/src/constants/theme.ts`](../../apps/app/src/constants/theme.ts) with the Pastoral Storybook tokens, shadows, bevels, and type scale from [`design-tokens.json`](design-tokens.json).
   - Build `apps/app/src/components/ui/` (`PaperScreen`, `BookplateCard`, `LinenButton`, `InsetField`, `BookCoverFrame`, `StatusSeal`, `BotanicalMedallion`, `ShelfLedge`, `NoticeBanner`, `BotanicalIcon`, `PastoralHeader`) and upgrade `GardenArtwork`.
2. **Phase 2 — Core Storybook Surfaces:**
   - Redesign Welcome / Sign-In (`PreviewAccountAccess` + signed-out `LibraryScreen`), **Your Library** (with `ShelfLedge` cards & floating pill CTA), **Bookshelf** (with `BookCoverFrame` `StoryCard`s & `EmptyBookshelf`), and **Auth Callback**.
3. **Phase 3 — Creation & Playback Surfaces:**
   - Redesign **Story Selection**, **Record a Story** (mounted watercolor-mat viewfinder + domed `RecordShutter`), **Draft Review & Bookshelf Picker**, and **Story Player** (`#2B2620` twilight theatre + `The End ❤️` bookplate overlay).
4. **Phase 4 — Management & Polish Pass:**
   - Migrate **Readers**, **Invite Reader**, **Parent Settings**, **Child Settings**, **Add a Child**, and **Profile Setup** onto `PaperScreen` + `BookplateCard` + `InsetField`, delete duplicate legacy button/card styles, and run full `lint`, `tsc`, `test:sweep`, `check:row-mapping`, and visual viewport review (`390×844` portrait + `844×390` landscape).
