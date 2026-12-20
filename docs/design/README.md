# Storytime design archive

This is the entry point for the product, interaction, and visual design work stored with the repository. Start here before changing user-facing screens.

## Sources of truth

| Reference | Authority |
|---|---|
| [MVP product requirements](product-requirements.md) | User journeys, product behavior, roles, required copy, accessibility requirements, and MVP boundaries. |
| [Pastoral Storybook UI design blueprint](design-blueprint.md) | Active visual & tactile blueprint (2026-12-06), with current chair-fabric brand overrides: Chair Blue `#1D2C3C`, Chair Tan `#BD9B7D`, Warm Weave `#977657`, Oatmeal `#F3EADB`, and the blue-and-tan two-bird mark. |
| [Watercolor Garden design language](design-language.md) | Original 2026-10-15 direction record, typography decision, and exact PRD copy table. |
| [Design values (JSON)](design-tokens.json) | Machine-readable historical palettes plus current app brand overrides. |
| [Decision register](../architecture/decision-register.md) and [project plan](../plan/README.md) | Product and implementation decisions, project constraints, and current work. |

When references disagree, follow the PRD for product behavior and copy, the decision register for decided product constraints, and the [Pastoral Storybook UI design blueprint](design-blueprint.md) for visual, tactile, and component implementation. The initial Watercolor Garden palette and fonts landed in PR #42, and initial original vector illustrations live in [`GardenArtwork`](../../apps/app/src/components/garden/garden-artwork.tsx) (Roadmap 18).

## Design assets and explorations

| Artifact | What it contains |
|---|---|
| [Pastoral Blueprint plates](blueprint/01-mood-and-materials.jpg), [Library & Bookshelf](blueprint/02-library-and-bookshelf.jpg), [Record & Review](blueprint/03-record-and-review.jpg), and [Player, Readers & Settings](blueprint/04-player-readers-settings.jpg) | Visual reference plates for the 2026-12-06 Pastoral Storybook blueprint (tactile materials, all core flows, synthetic names only). |
| [Selected Bookshelf mockup](../plan/assets/watercolor-garden/bookshelf.png) and [Record a Story mockup](../plan/assets/watercolor-garden/record.png) | Earlier 2026-10-15 Watercolor Garden v1 mockups. The surrounding [option notes](../plan/assets/watercolor-garden/README.md) and [mockup spec](../plan/assets/watercolor-garden/SPEC.md) record decision context. |
| [App icon option 1](../plan/assets/v1.png) | Jake's 2026-10-15 pick (book with blossoms), shipped as the app icon and splash in PR #43. |
| [Interactive browser prototype](../../dist/index.html) | Demonstrates the earlier Parent and Reader journeys; see its [behavior](../../dist/app.js) and [styles](../../dist/style.css). Treat it as a flow reference, not the selected visual spec. |
| [18-screen UX reference](../../dist/assets/design/ux-reference.png) | Earlier screen examples. Its copy and visual treatment may be out of date; current docs take precedence. |
| [Detailed FigJam flow](https://www.figma.com/board/XV7WNzwQ8QsPz2MHEtXHG8/Family-Story-%E2%80%94-Detailed-flow-with-screen-wireframes?node-id=0-1&p=f&t=yBeRTkbjmRfhuupL-0) and [repository snapshot](../../assets/design/figjam/family-story-detailed-flow.png) | Earlier end-to-end screen flow and decision branches. Use current PRD and decision records for updated behavior and copy. |
| [Chair fabric reference](../../assets/design/references/chair-fabric-reference.jpeg) | Earlier user-provided visual inspiration, preserved as design history. |
| [Storytime logo](../../assets/brand/storytime-logo.svg) | Floating blue-and-tan two-bird logo for README/web ([dark-mode variant](../../assets/brand/storytime-logo-dark.svg)); [app icon SVG](../../apps/app/assets/brand/storytime-icon.svg) keeps a square oatmeal background for app stores. |
| [Current Expo theme](../../apps/app/src/constants/theme.ts), [two-bird Storytime icon](../../apps/app/assets/brand/storytime-icon.svg), and [web font setup](../../apps/app/src/global.css) | Runtime palette and product mark; Chair Blue `#1D2C3C`, Chair Tan `#BD9B7D`, Warm Weave `#977657`, and Oatmeal `#F3EADB` are the current brand colors. |
| [Original garden illustrations](../../apps/app/src/components/garden/garden-artwork.tsx) | Reusable vector artwork for the Bookshelf, recording setup, Story covers, and empty states (Roadmap 18). |
| [Live browser prototype](https://family-story-bitsy-prototype.aliciarpeace.chatgpt.site/) | Published preview of the earlier interactive prototype. |

## Selected direction

The visual direction remains **Pastoral Storybook & Tactile Linen** (evolving Watercolor Garden), with a current chair-fabric brand override of Chair Blue `#1D2C3C`, Chair Tan `#BD9B7D`, Warm Weave `#977657`, and Oatmeal `#F3EADB` (sampled from [`chair-fabric-reference.jpeg`](../../assets/design/references/chair-fabric-reference.jpeg)). The two-bird open-book mark in [`storytime-icon.svg`](../../apps/app/assets/brand/storytime-icon.svg) is the current logo. Earlier palette details remain design history; use the override for those colors and follow the blueprint for other visual decisions. See [design-blueprint.md](design-blueprint.md) and [design-language.md](design-language.md).

Use only original decorative artwork. Keep illustrations away from text and controls. All mockups use synthetic names and invented sample media.

## Historical references

The browser prototype, 18-screen reference, chair fabric photo, and FigJam flow preserve earlier explorations. They remain useful for interaction history and broader flow context, but they do not override the selected design language or current product requirements. A prior attempt to refresh the FigJam wireframes was blocked by a Figma Starter-plan rate limit; the stored snapshot keeps the existing board reference available with the repository.
