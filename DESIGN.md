# DESIGN.md — RescueByte Visual & Craft Specification

> Single visual source of truth, synced to `kessler-motorcars` darkroom editorial tokens, `unslop`, `impeccable`, `emil-design-eng`, and `C:\Users\Asus\.gemini\config\DESIGN.md`.

## 1. Unslop 5-Line Direction
- **Product:** RescueByte coordinates time-critical surplus food handovers from commercial kitchens to verified NGOs with mandatory physical inspection and Gemini photo screening.
- **Character:** Quiet, exact, architectural, high-contrast.
- **World:** Darkroom dispatch desk and field inspection ledger framed in matte warm obsidian and brushed antique bronze.
- **Focal Moments:** (1) Immediate `y = 0` split dispatch console with live network totals & Scan/Upload Photo workbench; (2) Dual-source Advisory & Inspection Ledger separating donor facts, Gemini visual screening notes, and mandatory human physical checks.
- **Signature Detail:** Sharp `0px` architectural framing with `1px` warm-stone hairline borders, brushed bronze uppercase eyebrow indices (`11px`, `tracking-[0.22em]`), subtle film-grain backdrop, and explicit provenance tags (`Donor supplied` / `System calculated` / `Model generated` / `Measured`).

## 2. Color Tokens (Kessler Darkroom Palette — WCAG 2.2 AA Checked)
| Token | CSS Variable | Hex | Usage |
|---|---|---|---|
| Obsidian Canvas | `--bg-canvas` | `#0D0C0A` | Primary page background (matte warm obsidian) |
| Surface Drawer | `--bg-surface` | `#11100D` | Cards, panels, modals, dropdowns, `<select>` menus, drawers |
| Surface Subtle | `--bg-subtle` | `#181612` | Table headers, secondary inputs, hover wash |
| Ink Primary | `--text-primary` | `#F3EFE6` | Primary copy, headings, metrics (warm ivory, ~15.8:1 on `#0D0C0A`) |
| Ink Secondary | `--text-secondary` | `#9E978B` | Metadata, helper copy, table labels (muted stone, ~6.4:1 on `#0D0C0A`) |
| Ink Muted | `--text-muted` | `#6E685E` | Hairline labels, rule timestamps, captions |
| Bronze Accent | `--accent-bronze` | `#C9A461` | Primary CTAs, active nav accent, focus ring, emblem strokes |
| Bronze Hover | `--accent-bronze-hover` | `#D6B472` | Primary CTA hover fill |
| Bronze Subtle | `--accent-bronze-subtle` | `rgba(201, 164, 97, 0.14)` | Subtle bronze tint for active table/drawer indicators |
| Confirmed Sage | `--status-confirmed` | `#6EE7B7` | Verified / passed state ink on `#0D0C0A` / `#11100D` |
| Warning Amber | `--status-amber` | `#F59E0B` | Hold / warning / expiring indicators & borders |
| Error Crimson | `--status-error` | `#F87171` | Failed checks, rejected states, validation errors |
| Border Hairline | `--border-hairline` | `rgba(243, 239, 230, 0.14)` | 1px sharp structural dividers & frame outlines |
| Border Bronze | `--border-bronze` | `rgba(201, 164, 97, 0.32)` | Active container borders & ledger frames |

- **Zero light-on-dark leaks:** Every `<select>`, `<option>`, modal dialog, drawer, and dropdown binds explicitly to `--bg-surface` (`#11100D`), `--text-primary` (`#F3EFE6`), and `--border-hairline`.
- **Zero banned patterns:** Zero purple/blue gradients, zero neon glows, zero blurred decorative blobs, zero `rounded-full` pill clutter, zero emoji icons, zero `1px` side-bar stripes.
- **Sharp geometry:** Strictly `0px` (`rounded-none`) architectural framing on buttons, cards, inputs, panels, and badges.

## 3. Typography & Self-Hosted Bundled Assets
- **Display & Headings:** `Newsreader` (serif, weights `400`, `500`, `600`, italic `400`, self-hosted `.woff2` in `/fonts/`).
- **UI & Body:** `Source Sans 3` (weights `400`, `500`, `600`, self-hosted `.woff2` in `/fonts/`).
- **Tabular Codes & Telemetry:** `IBM Plex Mono` (weights `400`, `500`, self-hosted via `@fontsource/ibm-plex-mono`) for pickup codes, rule IDs, timestamps, weights, temperatures, and coordinates.
- **Numerals:** `font-variant-numeric: lining-nums tabular-nums;` applied across all weights (`kg`), temperatures (`°C`), distances (`km`), ETAs, and countdowns.
- **Icons:** `lucide-react` exclusively (`16px`/`18px`, `strokeWidth={1.5}`), inheriting text color.

## 4. Bespoke Brand Mark (`BrandLogo.tsx`)
- Inline SVG emblem (`28×28` in navbar, `24×24` in footer): geometric octagonal hairline vault in brushed bronze (`#C9A461`) enclosing an inner calibrated cross-handover notch in `#F3EFE6`, paired with `RescueByte` wordmark in `Newsreader` weight `500`.

## 5. Layout, `y = 0` Utility & Responsive Floor
- **Document Flow:** `min-h-screen flex flex-col` with `overflow-x: clip` ONLY. Never `h-screen` or `overflow-hidden` on `html`, `body`, or page containers.
- **First Viewport (`y = 0`):** Fixed/sticky `72px` translucent obsidian top bar (`#0D0C0A/90`, backdrop blur) with bespoke logo, single-line navigation, live SSE status dot, notifications drawer button, and sign-in / active account link — immediately followed at `y = 0` by the 12-column live operational console (no "Sign in required" wall blocking `/`).
- **Viewports Verified:** `1280×720`, `1440×900`, `768×1024`, and `390×844` (zero horizontal overflow; `>= 44×44px` tap targets on volunteer mobile screens).
- **Motion (`emil-design-eng`):** Custom `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, durations `150–240ms`, `:active { transform: scale(0.97) }`, transitions strictly on `transform`, `opacity`, `background-color`, `border-color`, `color`, full `@media (prefers-reduced-motion: reduce)` support.
