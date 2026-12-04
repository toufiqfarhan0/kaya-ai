# SiteLens design system (`DESIGN.md`)

## Visual world

Archival Engineering Monograph paired with a Daylight Field Instrument palette. Warm architectural rag paper (`#F4F3EF`) meets stark carbon surfaces (`#111111`), crisp `1px` rules, and `0px` corners across all controls. A single Safety Vermilion accent (`#B8330A`) marks critical holds, primary actions, and reticle crosshairs.

## Typography

- Primary Sans (`--font-sans`): `IBM Plex Sans` (weights `400`, `500`, `600`, `700`), tabular figures (`tabular-nums`) for PO numbers, CAD coordinates, variances, latencies, and SHA-256 digests.
- Technical Monospace (`--font-mono`): `JetBrains Mono` for JSON payloads, schemas, and launch commands.

## Color tokens

| Role | Variable | Hex | Usage |
|---|---|---|---|
| Command Ink / Dark Plate | `--sl-cmd` | `#111111` | Brand mark header, footer, MCP JSON drawer |
| Dark Plate Surface | `--sl-cmd-surface` | `#181817` | Code chrome headers |
| Dark Plate Border | `--sl-cmd-border` | `#2E2E2B` | Dark panel structural hairline |
| Daylight Canvas | `--sl-canvas` | `#F4F3EF` | Workbench page ground |
| Instrument Surface | `--sl-surface` | `#FFFFFF` | Active panels, tables, inputs, dialogs |
| Recessed Well | `--sl-recessed` | `#ECEAE3` | Secondary wells and table headers |
| Drafting Sheet Plate | `--sl-plate` | `#F9F8F4` | CAD SVG viewport surface |
| Hairline Border | `--sl-hairline` | `#D2CFC5` | Row and cell rules |
| Strong Structural Rule | `--sl-hairline-strong` | `#9E9B90` | Outer frames and buttons |
| Primary Ink | `--sl-ink` | `#111111` | Headings, primary labels, verified badges |
| Secondary Ink | `--sl-secondary` | `#383733` | Supporting prose |
| Muted Ink | `--sl-mute` | `#595750` | Metadata captions |
| Safety Vermilion | `--sl-brand` | `#B8330A` | Critical alerts, primary actions, focus rings |
| Brand Bright Step | `--sl-brand-bright` | `#F06A3D` | Brand mark square, dark-surface callouts |
| Brand Tint | `--sl-brand-tint` | `#FCF1ED` | Critical verdict banner surface |

## Layout and interaction rules

- Corner geometry uses `0px` radius (`rounded-none`) across buttons, cards, badges, inputs, and dialogs alongside `1px` structural hairline borders.
- Top chrome stays a single navigation row with a square vermilion emblem matching the footer mark and `icon.svg` favicon.
- Transitions and layout animations respect `prefers-reduced-motion`.
