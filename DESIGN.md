# DESIGN.md — RescueByte Visual & Craft Specification

> Grounded in `ui-ux-pro-max`, Fontshare (`Cabinet Grotesk` + `Satoshi`), Uncut (`@fontsource/uncut-sans`), and `IBM Plex Mono` for crisp architectural food-rescue operations.

## 1. Visual Direction
- **Product:** RescueByte connects kitchens, verified NGOs, and nearby volunteers for surplus food pickup and physical arrival verification.
- **Character:** Quiet, grounded, high-contrast, operational.
- **World:** Mineral Stone Canvas (`#F8F9F8`) paired with crisp White Surfaces (`#FFFFFF`), Deep Forest Pine contrast bands (`#0F291E`), Deep Pine actions (`#134E32`), and warm Stone hairlines (`#E3E6E3`).
- **Typography:**
  - **Display Headings & Wordmark (`--font-display`):** `Cabinet Grotesk` (self-hosted `.woff2` weights `500`, `700` in `frontend/public/fonts/`).
  - **UI & Body Copy (`--font-sans`):** `Satoshi` (self-hosted `.woff2` weights `400`, `500`, `700` in `frontend/public/fonts/`).
  - **Numerical KPIs, Step Counters & Timers (`--font-num`):** `Uncut Sans` (`@fontsource/uncut-sans`, weights `400`–`700`, `tabular-nums`).
  - **Handover Codes & Batch IDs (`--font-mono`):** `IBM Plex Mono` (`@fontsource/ibm-plex-mono`, weights `400`, `500`).

## 2. Color Tokens (`frontend/src/app/globals.css`)
| Token | CSS Variable | Hex / Value | Usage |
|---|---|---|---|
| Mineral Stone Canvas | `--bg-canvas` | `#F8F9F8` | Page canvas & viewport ground |
| Pure White Surface | `--bg-surface` | `#FFFFFF` | Header, cards, forms, batch ledger |
| Subtle Surface | `--bg-subtle` | `#EFF1EF` | Secondary hover surfaces |
| Deep Forest Pine | `--bg-dark` | `#0F291E` | Verification band & footer |
| Charcoal Pine Ink | `--text-primary` | `#141917` | Headings, values, primary copy |
| Secondary Pine Ink | `--text-secondary` | `#4A554E` | Descriptions, body metadata |
| Muted Ink | `--text-muted` | `#6E7872` | Captions, empty hints |
| Deep Pine Action | `--accent-pine` | `#134E32` | Primary CTAs, active nav indicator |
| Deep Pine Hover | `--accent-pine-hover` | `#0D3824` | Primary button hover state |
| Stone Hairline | `--border-stone` | `#E3E6E3` | Structural dividers & card outlines |
| Strong Stone Border | `--border-strong` | `#CFD4CF` | Interactive outline buttons & inputs |
