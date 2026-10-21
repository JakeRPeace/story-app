# Family Story design archive

This is the entry point for the product, interaction, and visual design work stored with the repository. Start here before changing user-facing screens.

## Sources of truth

| Reference | Authority |
|---|---|
| [MVP product requirements](product-requirements.md) | User journeys, product behavior, roles, required copy, accessibility requirements, and MVP boundaries. |
| [Watercolor Garden design language](design-language.md) | Selected visual direction, component treatment, typography, color starting points, and visual implementation guidance. |
| [Design values (JSON)](design-tokens.json) | Machine-readable values grouped by selected direction, current app theme, and legacy prototype reference. |
| [Decision register](../architecture/decision-register.md) and [project plan](../plan/README.md) | Product and implementation decisions, project constraints, and current work. |

When references disagree, follow the PRD for product behavior and copy, the decision register for decided product constraints, and the design-language spec for visual direction. The current app theme implements the Watercolor Garden palette and fonts (PR #42); the initial original vector illustrations are in [`GardenArtwork`](../../apps/app/src/components/garden/garden-artwork.tsx) (Roadmap 18).

## Design assets and explorations

| Artifact | What it contains |
|---|---|
| [Selected Bookshelf mockup](../plan/assets/watercolor-garden/bookshelf.png) and [Record a Story mockup](../plan/assets/watercolor-garden/record.png) | The selected Watercolor Garden direction. The surrounding [option notes](../plan/assets/watercolor-garden/README.md) and [mockup spec](../plan/assets/watercolor-garden/SPEC.md) record its decision context. |
| [App icon option 1](../plan/assets/v1.png) | Jake's 2026-10-15 pick (book with blossoms), shipped as the app icon and splash in PR #43. |
| [Interactive browser prototype](../../dist/index.html) | Demonstrates the earlier Parent and Reader journeys; see its [behavior](../../dist/app.js) and [styles](../../dist/style.css). Treat it as a flow reference, not the selected Watercolor Garden visual spec. |
| [18-screen UX reference](../../dist/assets/design/ux-reference.png) | Earlier screen examples. Its copy and visual treatment may be out of date; current docs take precedence. |
| [Detailed FigJam flow](https://www.figma.com/board/XV7WNzwQ8QsPz2MHEtXHG8/Family-Story-%E2%80%94-Detailed-flow-with-screen-wireframes?node-id=0-1&p=f&t=yBeRTkbjmRfhuupL-0) and [repository snapshot](../../assets/design/figjam/family-story-detailed-flow.png) | Earlier end-to-end screen flow and decision branches. Use current PRD and decision records for updated behavior and copy. |
| [Chair fabric reference](../../assets/design/references/chair-fabric-reference.jpeg) | Earlier user-provided visual inspiration, preserved as design history. |
| [Family Story logo](../../assets/brand/story-app-logo.png) | Existing brand asset. |
| [Current Expo theme](../../apps/app/src/constants/theme.ts) and [web font setup](../../apps/app/src/global.css) | Values currently applied in the app. These implement the Watercolor Garden palette and fonts (PR #42). |
| [Original garden illustrations](../../apps/app/src/components/garden/garden-artwork.tsx) | Reusable vector artwork for the Bookshelf, recording setup, Story covers, and empty states (Roadmap 18). |
| [Live browser prototype](https://family-story-bitsy-prototype.aliciarpeace.chatgpt.site/) | Published preview of the earlier interactive prototype. |

## Selected direction

The selected direction is **Watercolor Garden**: warm cream paper, soft sage and blush watercolor accents, original hand-painted garden details, gently irregular cards, Cormorant Garamond headings, and Lora body type. The 390 × 844 references are not fixed screen dimensions. See [design-language.md](design-language.md) for detailed constraints, required visual treatment, accessibility notes, and exact copy pointers.

Use only original decorative artwork. Keep illustrations away from text and controls. The selected mockups use fixture content; use synthetic names and invented sample media in implementation.

## Historical references

The browser prototype, 18-screen reference, chair fabric photo, and FigJam flow preserve earlier explorations. They remain useful for interaction history and broader flow context, but they do not override the selected design language or current product requirements. A prior attempt to refresh the FigJam wireframes was blocked by a Figma Starter-plan rate limit; the stored snapshot keeps the existing board reference available with the repository.
