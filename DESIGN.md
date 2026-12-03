# DESIGN.md — RescueByte Visual & Craft Specification

> Grounded in `ui-ux-pro-max` ("Accessible & Ethical" + "Trust & Authority"), PRD §14, `.agents/skills/{atelier-ui,anti-slop-design,better-ui,better-typography,design-how-ui-review}`, and clean daylight white + multi-color semantic clarity.

## 1. Visual Direction
- **Product:** RescueByte connects kitchens, verified NGOs, and nearby volunteers for surplus food pickup and physical arrival verification.
- **Character:** Bright, approachable, trustworthy, structured.
- **World:** Crisp white editorial canvas (`#FFFFFF` / `#F7FAF8`) accented with Civic Forest Green (`#14532D`), Fresh Emerald (`#16A34A`), Harvest Orange (`#EA580C`), and Deep Teal (`#0F766E`).
- **Typography (`awesome-oss-fonts` + `ui-ux-pro-max`):**
  - **UI & Metrics:** `IBM Plex Sans` (`@fontsource/ibm-plex-sans`, weights `400`, `500`, `600`) with `font-variant-numeric: lining-nums tabular-nums`.
  - **Display Headings & Wordmark:** `Newsreader` (self-hosted `.woff2`, weights `400`, `500`) on `<h1>` / `<h2>` titles and the `RescueByte` header mark.
  - **Handover Code:** `IBM Plex Mono` (`@fontsource/ibm-plex-mono`) for 6-character handover verification tokens.

## 2. Color Tokens
| Token | CSS Variable | Hex / Value | Usage |
|---|---|---|---|
| Pure White Canvas | `--bg-canvas` | `#FFFFFF` | Viewport canvas & cards |
| Soft Neutral Band | `--bg-subtle` | `#F3F6F4` | Hover surfaces, secondary sections |
| Deep Slate Ink | `--text-primary` | `#0F172A` | Headings, values, primary copy (~16.8:1) |
| Muted Slate Ink | `--text-secondary` | `#475569` | Helper labels, metadata (~7.1:1) |
| Civic Forest | `--accent-forest` | `#14532D` | Primary action fill, active nav highlight |
| Harvest Orange | `--accent-orange` | `#EA580C` | Live batch highlights, testing workflow CTAs |
| Harvest Teal | `--accent-teal` | `#0F766E` | Dispatch metrics & volunteer cues |
| Hairline Border | `--border-hairline` | `#E2E8F0` | Structural card borders & dividers |
