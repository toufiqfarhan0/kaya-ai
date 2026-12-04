# SiteLens Design Context Index (`/docs`)

- `style.md` (`../style.md`): Master 1-page monograph specification, banned list, and layout spec.
- **Research & Positioning**: SiteLens serves field engineers, commissioning leads, and receiving clerks verifying mechanical/electrical installs against CAD drawings and open purchase orders while keeping Kaya Amber grounded to SHA-256 project truth.
- **Structure**:
  1. Single-band Obsidian Header (`ui/nav.tsx`) -> Brand mark, 4 anchor links, inline cockpit link, tabular live PO summary.
  2. Broadsheet Opening Plate (`page.tsx`) -> Roman three-line statement, 11-word brief, single primary Safety Vermilion CTA (`Open live workbench`), paired beside an orthographic `M-301 / M-401` elevation delta plate.
  3. Live Instrument Workbench (`SiteLensWorkbench.tsx`) -> Project selector, 3 flat tabular KPIs, flush 6-preset strip, asymmetric `4:8` field-capture / verdict + CAD overlay split, full-width cited sources & actions ledger, collapsible Amber MCP JSON envelope.
  4. Editorial Sections (`#specification`, `#architecture`, `#faq`) -> Continuous `1px`-ruled numbered workflows (`01`..`03`), seamless 4-stage pipeline strip + specification matrix, unboxed ruled FAQ accordion, solid carbon footer.
- **Constraints**:
  - Single typeface (`IBM Plex Sans` with `tabular-nums`).
  - Strict monochrome paper/carbon (`#F4F3EF`, `#FFFFFF`, `#ECEAE3`, `#111111`) plus single chromatic accent (`#B8330A` Safety Vermilion).
  - Hard `0px` architectural corners and zero drop shadows (`box-shadow: none`).
  - Zero tracked-caps micro-labels, zero middle dots (`·`), zero card grids, zero dual-button hero.
