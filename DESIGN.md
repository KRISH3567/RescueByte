# DESIGN.md — RescueByte Visual & Craft Specification

> Grounded in `.agents/skills/{atelier-ui,anti-slop-design,better-ui,better-typography,design-how-ui-review}`, `unslop`, `impeccable`, `ui-ux-pro-max`, `humanizer`, `awesome-oss-fonts`, and warm obsidian-bronze darkroom grading.

## 1. Visual Direction
- **Product:** RescueByte coordinates surplus food pickup and handover verification between commercial kitchens, coordinators, and volunteers.
- **Character:** Quiet, grounded, legible, human.
- **World:** Warm darkroom dispatch desk pairing matte obsidian grounds with antique bronze highlights.
- **Typography (`awesome-oss-fonts` + `ui-ux-pro-max`):**
  - **UI & Metrics:** `IBM Plex Sans` (`@fontsource/ibm-plex-sans`, weights `400`, `500`, `600`) with `font-variant-numeric: lining-nums tabular-nums` so counts, weights (`kg`), temperatures (`°C`), percentages, and timestamps align crisply without robotic monospacing.
  - **Display Headings & Wordmark:** `Newsreader` (self-hosted `.woff2`, weights `400`, `500`) used sparingly on page `<h1>` titles and the `RescueByte` header mark.
  - **Handover Code:** `IBM Plex Mono` (`@fontsource/ibm-plex-mono`) reserved strictly for 6-character handover verification tokens.
- **Anti-Slop Craft Rules:**
  - Zero tracked uppercase eyebrow kickers above headings.
  - Zero middle-dot (`·`) text chains, zero `#1`/`#2` title prefixes, zero raw backend enum badges (`READY_GEMINI`, `HOLD_REVIEW`), and zero `■` square bullets.
  - Zero nested card cages: elevated `#151310` panels (`rounded-xl`, hairline `rgba(243, 239, 230, 0.09)` borders) and whitespace-separated table/list rows (`divide-y`) rather than stacked rectangular boxes.
  - Minimum `12px` functional UI text and `>= 4.5:1` WCAG AA contrast (`#A8A095` secondary text on `#0D0C0A` and `#151310`).
  - Proper `<h1>` -> `<h2>` -> `<h3>` heading order and `text-wrap: pretty` on body copy.

## 2. Color Tokens
| Token | CSS Variable | Hex / Value | Usage |
|---|---|---|---|
| Obsidian Canvas | `--bg-canvas` | `#0D0C0A` | Primary viewport canvas |
| Elevated Panel | `--bg-surface` | `#151310` | Cards, panels, modals, dropdowns, `<select>` menus |
| Subtle Surface | `--bg-subtle` | `#1D1A16` | Inputs, table headers, subtle row hover |
| Ink Primary | `--text-primary` | `#F3EFE6` | Headings, values, active text (~15.8:1) |
| Ink Secondary | `--text-secondary` | `#A8A095` | Labels, helper text, metadata (~7.1:1 on `#0D0C0A`) |
| Bronze Accent | `--accent-bronze` | `#C9A461` | Primary action fill, active selection, focus ring |
| Bronze Hover | `--accent-bronze-hover` | `#D6B472` | Primary hover fill |
| Confirmed Ink | `--status-confirmed` | `#6EE7B7` | Passed / completed / verified states |
| Warning Amber | `--status-amber` | `#F59E0B` | Needs review / pending states |
| Error Ink | `--status-error` | `#FCA5A5` | Failed checks / rejected / error alerts |
| Hairline Border | `--border-hairline` | `rgba(243, 239, 230, 0.10)` | Quiet structural borders and dividers |
