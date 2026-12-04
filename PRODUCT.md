# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Field Engineers & Superintendents:** inspecting heavy MEP/electrical equipment placement on-site against structural drawings and submittals using tablets or laptops before rigging/bolting.
- **Receiving Clerks & Logistics Coordinators:** reconciling vendor packing slips against open purchase orders at site gates before signing bills of lading (BOL).
- **Project Managers & Kaya Amber (MCP Agent):** reviewing escalated ambiguous matches, approving idempotent human handoffs, and auditing SHA-256 verification trails across projects.

## Product Purpose

SiteLens is a grounded multimodal field verification workbench and MCP server for construction supply chains. It prevents wrong-floor installations, short-shipment gate losses, and fabricated purchase-order links by verifying physical site captures (equipment nameplates, packing slips, walkdown audio) deterministically against project SQLite purchase orders, CAD drawing zones, submittals, and schedules.

## Positioning

Unlike generic multimodal vision wrappers that guess answers on uncertain text, SiteLens enforces a deterministic `0.78` confidence escalation gate, searches strictly inside the active project's indexed SQLite records (`NO_MATCH -> UNMATCHED_FLAG`), redacts faces and worker PII locally before VLM inference, and exposes identical structured contracts over REST and Kaya Amber MCP (`SiteLensResponse` + SHA-256 `evidence_hash`).

## Operating Context

- Works in **Local Mode** (`RapidOCR` + deterministic rules + `.segments.json`, `$0.00` inference cost) and **Hybrid Mode** (`Gemini Flash Lite` multimodal extraction + `RapidOCR` + `OpenCV` local face blur, `~$0.00014–$0.00015` per check).
- Serves CAD floorplan plates (`M-301.svg`, `M-401.svg`, `E-201.svg`, `YARD-01.svg`) with exact target coordinates from `data/project_horizon/drawings_zones.json`.
- Supports custom BYOD project bundles imported at runtime (`POST /api/v1/projects/import`).

## Capabilities and Constraints

- Four operational workflows: Equipment Placement Verification (`verify_site_equipment`), Gate Delivery Reconciliation (`reconcile_gate_delivery`), Privacy-Safe Site-Walk Ledger (`process_site_walk_audio`), and Material Staging Locator (`locate_material`), plus atomic human handoff resolution (`resolve_human_handoff`).
- Bounded image (`10 MB`) and audio (`25 MB`) uploads, SQLite WAL concurrency, and strict fixture path sandboxing.
- Zero fabricated POs, schedules, or external customer benchmarks.

## Evidence on Hand

- `data/project_horizon/` seeded 12MW Tier-III Data Center fixture set (8 PO lines, 6 CAD zones, 4 architectural `.svg` floorplans, real uploaded nameplate verification tested with `real_internet_nameplate.jpg`).
- Automated test coverage: `38` backend `pytest` checks (`mypy --strict`, `ruff`), `11` React Testing Library Vitest specs, and `2` Playwright end-to-end specs covering `/`, `/workbench`, `/docs`, and `/pitch`.

## Accessibility & Inclusion

- High-contrast text (`>= 4.5:1`), visible focus rings (`--sl-brand`), WAI-ARIA `tablist`/`tab`/`tabpanel` keyboard navigation, screen-reader live announcements (`role="status"`), and `prefers-reduced-motion` support across all Motion transitions and scrolling.
