# DESIGN.md — RescueByte v2.0 Visual & Craft Specification

> Grounded in `ui-ux-pro-max` (Editorial Grid + Swiss Civic Utility), `unslop` (quiet mineral neutral chrome `#F4F5F4`, edge-to-edge culinary workspace, 4px grid, weights 400/500), `Cabinet Grotesk` + `Satoshi`, `Uncut Sans` (`tabular-nums`), and `IBM Plex Mono`.

## 1. Visual Direction
- **Product:** Hyperlocal surplus food recovery & discounted direct rescue marketplace (₹0 Free or 1%–40% max) connecting kitchens/shops directly with verified NGOs, local buyers, and RescuePass holders.
- **Character:** Editorial, civic, grounded, unhurried.
- **World:** Natural daylight pantry and stainless kitchen workspace — quiet mineral neutral surfaces paired with natural culinary photography and a single Deep Pine accent (`#134E32`).
- **Focal Moments:** Live Photo Intake Scanner (Gemini Vision freshness & MRP extraction strip) and Real-Time Batch Ledger with strict tabular numerals and price-cap transparency.
- **Typography:**
  - **Display Headings & Wordmark (`--font-display`):** `Cabinet Grotesk` (`500`, `700` `.woff2` in `frontend/public/fonts/`).
  - **UI & Body Copy (`--font-sans`):** `Satoshi` (`400`, `500`, `700` `.woff2` in `frontend/public/fonts/`).
  - **Numerical KPIs, Prices & Timers (`--font-num`):** `Uncut Sans` (`@fontsource/uncut-sans`, `lining-nums tabular-nums`).
  - **OTP Codes, Payment IDs & Batch IDs (`--font-mono`):** `IBM Plex Mono`.

## 2. Semantic Color Tokens (`frontend/src/app/globals.css`)
| Token | CSS Variable | Hex / Value | Usage |
|---|---|---|---|
| Quiet Mineral Ground | `--bg-canvas` | `#F4F5F4` | Page canvas |
| Elevated Surface | `--bg-surface` | `#FFFFFF` | Header, interactive forms, popovers, dialogs |
| Soft Slate Band | `--bg-subtle` | `#EAECEB` | Intake strip & table row hover |
| Editorial Dark Stage | `--bg-dark` | `#121714` | Verification stage & footer |
| Primary Ink | `--text-primary` | `#141715` | Headings, values, primary copy |
| Secondary Ink | `--text-secondary` | `#48504B` | Descriptions, metadata |
| Muted Ink | `--text-muted` | `#6A726D` | Timestamps, hints |
| Deep Pine Accent | `--accent-pine` | `#134E32` | Primary actions, active border, sliders |
| Hairline Border | `--border-stone` | `#DCE0DD` | Structural dividers |
| Strong Border | `--border-strong` | `#C4C9C5` | Input & outline borders |

## 3. UI Craft & Brand Mark Rules
- **Custom Inline SVG Logo (`BrandLogo.tsx`):** Geometric leaf-and-crate SVG emblem paired with `Cabinet Grotesk` wordmark (replaces raster logo `<img>` dependency and raw Lucide icons).
- **Document Flow:** Root layout uses `min-h-screen flex flex-col` (`overflow-x: clip`), zero `h-screen`/`overflow-hidden` page traps, `1px` crisp hairlines, tactile `:active { transform: scale(0.97) }` press feedback.
- **DOM Security:** All Leaflet map popups use DOM nodes with `textContent` (zero HTML string interpolation), and all post-login `next=` paths enforce relative single-slash sanitization.
