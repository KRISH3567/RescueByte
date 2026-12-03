# DESIGN.md — RescueByte Visual & Craft Specification

> Single visual source of truth, synced to `PRD.md` §14, `unslop`, `impeccable`, `emil-design-eng`, and `C:\Users\Asus\.gemini\config\DESIGN.md`.

## 1. Unslop 5-Line Direction
- **Product:** RescueByte coordinates time-critical surplus food handovers from commercial kitchens to verified NGOs with mandatory human inspection.
- **Character:** Calm, exact, civic, tactile.
- **World:** Field dispatch ledger and kitchen temperature logbook on warm unbleached paper.
- **Focal Moments:** (1) Live time-remaining & active-stage progress strip on every rescue card/detail view; (2) Dual-source Advisory & Inspection Ledger separating donor facts, AI visual flags, and physical inspection checks without visual mixing.
- **Signature Detail:** A crisp hairline state indicator + tabular IST countdown (`HH:MM left`) paired with an explicit provenance tag (`Donor supplied` / `System calculated` / `Model generated` / `Measured`).

## 2. Color Tokens (PRD §14 — WCAG 2.2 AA Checked)
| Token | CSS Variable | Hex | Usage |
|---|---|---|---|
| Canvas | `--bg-canvas` | `#FAF9F6` | Page background (warm civic paper) |
| Surface | `--bg-surface` | `#FFFFFF` | Cards, panels, modals, dropdowns, sheets |
| Surface Subtle | `--bg-subtle` | `#F4F2ED` | Table headers, secondary inputs, hover wash |
| Ink Primary | `--text-primary` | `#1C2420` | Primary copy, headings, figures (14.8:1 on `#FAF9F6`) |
| Ink Secondary | `--text-secondary` | `#5F6B63` | Metadata, helper text, timestamps (5.3:1 on `#FFFFFF`) |
| Forest Primary | `--accent-forest` | `#14532D` | Primary CTAs, active nav accent, focus ring |
| Forest Hover | `--accent-green` | `#166534` | Button hover, confirmed state fill |
| Amber Fill | `--status-amber` | `#D97706` | Warning fills, icons, review-hold borders |
| Amber Ink | `--status-amber-ink` | `#92400E` | Amber text on light surfaces (7.1:1 contrast) |
| Error | `--status-error` | `#B42318` | Failed checks, rejected states, field errors (6.1:1) |
| Border Hairline | `--border-hairline` | `#E7E5E4` | 1px card/table/input borders |

- **Zero dark/light leaks:** Every dialog, dropdown, popover, drawer, and select binds directly to `--bg-surface`, `--text-primary`, and `--border-hairline`.
- **Zero banned patterns:** No purple/blue gradients, no neon glows, no blurred decorative blobs, no `rounded-full` pill clutter, no emoji icons.

## 3. Typography & Bundled Assets
- **UI & Headings:** `Plus Jakarta Sans` (weights `400`, `500`, `600` only — no `700–900`), self-hosted via `@fontsource/plus-jakarta-sans` (`font-display: swap`).
- **Tabular Codes & Telemetry:** `IBM Plex Mono` (weights `400`, `500`), self-hosted via `@fontsource/ibm-plex-mono` for pickup codes, rule IDs, timestamps, and coordinates.
- **Numerals:** `font-variant-numeric: lining-nums tabular-nums;` applied across all weights (`kg`), temperatures (`°C`), distances (`km`), ETAs, and countdowns.
- **Icons:** `lucide-react` exclusively (`16px`/`18px`, `strokeWidth={1.5}`), inheriting text color.

## 4. Bespoke Brand Mark
- Inline SVG emblem (`28×28` in navbar, `24×24` in footer): geometric interlocking parcel-and-leaf fold in `#14532D` and `#166534` with `#FAF9F6` negative-space handover notch, paired with `RescueByte` wordmark in `Plus Jakarta Sans` weight `600`. Never a raw Lucide icon in a box.

## 5. Layout, `y = 0` Utility & Responsive Floor
- **Document Flow:** `min-h-screen flex flex-col` with `overflow-x: clip` ONLY. Never `h-screen` or `overflow-hidden` on `html`, `body`, or page containers.
- **First Viewport (`y = 0`):** Compact `64px` top utility bar (logo, persistent `DEMO DATA` indicator when in demo mode, live SSE connection state, notifications trigger, current role/org & sign-out) immediately followed by role-scoped operational workspace (no decorative marketing hero).
- **Viewports Verified:** `1280×720`, `1440×900`, `768×1024`, and `390×844` (zero horizontal overflow; `>= 44×44px` tap targets on volunteer mobile screens).
- **Motion (`emil-design-eng`):** Custom `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, durations `150–240ms`, `:active { transform: scale(0.97) }`, transitions strictly on `transform`, `opacity`, `background-color`, `border-color`, `color` (never `transition-all`), full `prefers-reduced-motion` support.
