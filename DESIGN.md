# SiteLens design system (`DESIGN.md`)

## Visual world

Hallmark **Coral** stationery architecture: warm grey felt desk (`.co-desk` / `oklch(94.3% 0.008 64)`) layered under cream cotton stock sheets (`.co-stock` / `oklch(98.8% 0.0045 80)`), dark carbon board plates (`oklch(22% 0.011 40)`), tactile letterpress button bevels (`.co-btn-card`, `.co-btn-ink`), and pressed coral ink stamps (`.co-coral-stamp`, `--sl-brand` / `#c24828`, square emblem `--color-mark: #f06a3d`).

## Typography

- Primary Display & Body (`--font-display`, `--font-body`): `General Sans` (Fontshare 400, 500, 600), with `tabular-nums` (`tabular-figures`) for PO numbers, CAD coordinates, variances, latencies, and SHA-256 digests.
- Technical Monospace (`--font-outlier`): `Geist Mono` for JSON payloads, MCP tool names, schemas, and launch commands.

## Color tokens

| Role | Variable | Value | Usage |
|---|---|---|---|
| Command Ink / Dark Board | `--sl-cmd` / `--color-board` | `#23201E` / `oklch(22% 0.011 40)` | Brand header board, docs MCP board, JSON inspector |
| Warm Felt Desk | `--color-desk` | `oklch(94.3% 0.008 64)` | Primary hero & workbench desk ground |
| Cotton Stock Sheet | `--sl-surface` / `--color-cotton` | `#FDFBF7` / `oklch(98.8% 0.0045 80)` | Stationery inspection sheets, cards, tables, dialogs |
| Recessed Groove | `--sl-recessed` / `--color-paper-2` | `#EEEAE4` / `oklch(94.5% 0.007 55)` | Secondary wells, segmented controls, table headers |
| Drafting Sheet Plate | `--sl-plate` / `--color-paper-3` | `#E5E0D9` / `oklch(91.5% 0.009 55)` | CAD SVG viewport frame |
| Hairline Border | `--sl-hairline` / `--color-rule` | `#DCD6CE` / `oklch(87% 0.009 55)` | Row and cell dividers |
| Strong Structural Rule | `--sl-hairline-strong` | `#CAC3BA` / `oklch(81% 0.011 55)` | Frame edges and card outlines |
| Primary Ink | `--sl-ink` / `--color-ink` | `#221E1C` / `oklch(21% 0.012 38)` | Headings, primary labels, ink buttons |
| Muted Ink | `--sl-mute` / `--color-muted` | `#665F59` / `oklch(47% 0.013 45)` | Metadata captions (AA contrast) |
| Pressed Coral Ink | `--sl-brand` / `--color-paid` | `#C24828` / `oklch(55.5% 0.15 33)` | Critical holds, focus rings, stamp highlights |
| Emblem Square | `--color-mark` | `#F06A3D` | Top nav square mark, footer mark, `icon.svg` favicon |
| Coral Tint | `--sl-brand-tint` | `#FAEDE8` | Verdict alert banner & active stage tint (paired with `#A83A1E` text) |

## Layout and interaction rules

- Corner radii use `8px` (`--radius-card`, cards/stock) and `6px` (`--radius-input`, inputs/controls), paired with hairline shadows (`--edge-stock`, `--cast-stock`, `--press-groove`) and solid `0px` square Coral brand marks (`#f06a3d`).
- Single sticky top bar (`/` workbench, `/docs`, `/pitch`) with edge-aligned links and zero status/counter pill clutter.
- Transitions and layout animations respect `prefers-reduced-motion`.
