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
