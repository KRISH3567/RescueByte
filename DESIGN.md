# DESIGN.md — RescueByte Visual & Craft Specification

> Grounded in `ui-ux-pro-max` (`--design-system`, Editorial Grid + Minimalism & Swiss Style), `unslop` (quiet neutral chrome + edge-to-edge full-bleed photographic scene hero + weights 400/500), Fontshare (`Cabinet Grotesk` + `Satoshi`), Uncut (`@fontsource/uncut-sans`), and `IBM Plex Mono`.

## 1. Visual Direction
- **Product:** Surplus food recovery platform connecting kitchens and shops with extra food near expiry to nearby NGOs and volunteers who verify and deliver meals.
- **Character:** Editorial, civic, grounded, unhurried.
- **World:** Natural daylight pantry and stainless kitchen workspace — quiet mineral neutral surfaces paired with full-bleed culinary kitchen photography and a single Deep Pine accent (`#134E32`).
- **Layout:** Full-bleed photographic hero at `y = 0` (zero floating rounded hero box), edge-to-edge top Photo Intake band (`#EAECEB`), open typographic metrics and hairline-divided batch ledger (`#F4F5F4`), and edge-to-edge `#171E1A` verification band.
- **Typography:**
  - **Display Headings & Wordmark (`--font-display`):** `Cabinet Grotesk` (`500`, `700` `.woff2` in `frontend/public/fonts/`).
  - **UI & Body Copy (`--font-sans`):** `Satoshi` (`400`, `500`, `700` `.woff2` in `frontend/public/fonts/`).
  - **Numerical KPIs, Step Counters & Timers (`--font-num`):** `Uncut Sans` (`@fontsource/uncut-sans`, weights `400`–`700`, `tabular-nums`).
  - **Handover Codes & Batch IDs (`--font-mono`):** `IBM Plex Mono`.

## 2. Color Tokens (`frontend/src/app/globals.css`)
| Token | CSS Variable | Hex / Value | Usage |
|---|---|---|---|
| Quiet Mineral Ground | `--bg-canvas` | `#F4F5F4` | Page canvas |
| Elevated Surface | `--bg-surface` | `#FFFFFF` | Header, interactive surfaces, inputs |
| Soft Slate Band | `--bg-subtle` | `#EAECEB` | Edge-to-edge Photo Intake band & row hover |
| Editorial Dark Stage | `--bg-dark` | `#121714` | Full-bleed hero scrim & verification footer |
| Primary Ink | `--text-primary` | `#141715` | Headings, values, primary copy |
| Secondary Ink | `--text-secondary` | `#48504B` | Descriptions, metadata |
| Muted Ink | `--text-muted` | `#6A726D` | Timestamps, hints |
| Deep Pine Accent | `--accent-pine` | `#134E32` | Primary actions, active nav border |
| Hairline Border | `--border-stone` | `#DCE0DD` | Structural dividers |
| Strong Border | `--border-strong` | `#C4C9C5` | Input & outline borders |
