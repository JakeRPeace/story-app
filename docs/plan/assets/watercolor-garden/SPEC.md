# Family Story app — Watercolor Garden visual design mockups (HTML/CSS archive)

This folder preserves the selected Watercolor Garden mockup decision context. The HTML explorations that produced these screens lived outside the repository; only the selected mockups and notes are checked in here.

Each reference page is a phone screen rendered at 390×844: html/body width 390px, height 844px, overflow hidden, no scrollbars, nothing clipped or overflowing horizontally. Include a fake iOS status bar (9:41, signal/battery) at top ~47px and a home indicator bar at bottom.

Style brief: whimsical, classic English storybook feel (soft watercolor, cream paper texture, storybook serif type, hand-drawn borders, small woodland touches: leaves, acorns, mushrooms, ferns, berries, and simple ORIGINAL generic critters like a round hedgehog, a tiny mouse, a bird). Entirely original art: do NOT depict or imitate Beatrix Potter / Peter Rabbit characters (no rabbits in blue jackets, no clothed animals resembling hers, no "Peter", no Potter names). Keep it tasteful and polished, readable text (min 13px), good contrast.

Selected direction:
- **Watercolor Garden**: airy cream paper, soft sage/blush/butter watercolor washes blooming at edges, loose painted florals and leaves, Cormorant Garamond headings + Lora body, rounded soft cards with watercolor-blot covers.

Other storybook options explored during the same exercise (Woodland Nursery; Cozy Hearth Patchwork) were not selected and are not stored here.

## Screen 1: Bookshelf (bookshelf.html / bookshelf.png) — same content/layout as the real app
Vertical stack, padding ~24px sides:
- Header: title "Lily's Bookshelf" (subtitle size), tagline in italic below: "Stories from loved ones".
- List of Story cards (show 3–4; it's ok if the last is partly cut off by the bottom edge in a natural scroll way, but no horizontal overflow). Each card: a cover on the left (~72x96), and details on the right: title (max 2 lines), a reader row with a small round avatar showing the initial + "Read by NAME", and a date in secondary color.
  Fixture stories:
  1. "The Moonlit Meadow" — Book — Read by Grandma Rose — Oct 12, 2026
  2. "A Personal Story" — Personal Story (cover shows a heart, badge "Personal Story") — Read by Grandpa Walt — Oct 9, 2026
  3. "Pip and the Puddle Boat" — Book — Read by Auntie June — Sep 28, 2026
  4. "Goodnight, Little Lantern" — Book — Read by Grandma Rose — Sep 20, 2026
  Book covers: original illustrated mini covers in the option's style (fallback style = big initial letter + small "Book" badge is fine, decorated in theme).
- A primary floating/bottom action button "Record a Story" in theme style (the app has a record entry point).

## Screen 2: Record (record.html / record.png) — same content as the real app's record screen
- Title "Record a Story"; helper text "Stories can be up to 30 minutes."
- A large camera preview area (portrait, rounded, framed in theme style — show a soft placeholder scene, e.g. an illustrated reading nook / armchair silhouette with a book; no real photos) with a small "REC 00:00 / 30:00" style timer chip.
- A "Reading to Lily" small label with Grandma Rose's avatar initial.
- Big round record button centered below (themed: e.g. painted red berry / ink-ringed / felt button), small caption "Tap to start".
- Secondary text link "Use sample clip".
- A tip card: "Your Story is saved on this phone." in small text.
Everything must fit in 844px height with the status bar and home indicator.

Mockup pages were self-contained (inline CSS + SVG). Use these PNGs and notes as the visual reference for the Watercolor Garden UI pass; do not treat the 390×844 size as a fixed layout constraint.
