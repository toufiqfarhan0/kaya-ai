# SiteLens

On a 12MW hyperscale data center build, a field crew bolts a 4-ton chiller down in Plant Room 302 instead of the Level 4 penthouse, signs a Bill of Lading at Gate B with two 400A lug kits missing, or leaves panelboard ambiguity (`LP-2A` vs `LP-2B`) buried inside a voice memo. By the time anyone opens six disconnected ERP, BIM, and PDF tools, the crane is gone and rework costs \$50,000+ plus weeks of schedule slip.

That is why we built **SiteLens**: **Amber’s contextual eyes and ears on the job site** for **Kaya AI Grand Challenge: The Dawn of Superintelligence (Edition 2) — Track 02: Contextual Intelligence**. Snap an equipment nameplate, packing slip, or site-walk voice note — SiteLens blurs worker faces locally with OpenCV, extracts text via `RapidOCR` + optional Gemini Flash Lite, checks deterministic SQLite POs/submittals/drawings, escalates below `0.78` confidence instead of guessing, and returns cited structured JSON (`SiteLensResponse` + SHA-256 `evidence_hash`) identically over REST and a 6-tool **Model Context Protocol (MCP)** server for Amber.

Run locally via [Quick start](#quick-start), jump straight to [Judge SiteLens in 60–90 seconds](#judge-sitelens-in-6090-seconds), explore the [Interactive Pitch Deck](./PITCH_DECK.md), or follow the [Demo Video Script](./DEMO_SCRIPT.md). *(Add your live Vercel URL and YouTube/Loom demo link before Round 1 Devpost submission.)*

---

## Table of contents

- [What it is](#what-it-is)
- [Who it is for](#who-it-is-for)
- [Track 02 — Contextual Intelligence](#track-02--contextual-intelligence)
- [Important links and surfaces](#important-links-and-surfaces)
- [Screenshots and live walkthroughs](#screenshots-and-live-walkthroughs)
- [Project Horizon reference plates](#project-horizon-reference-plates)
- [Built with](#built-with)
- [Prerequisites](#prerequisites)
- [Quick start](#quick-start)
- [Judge SiteLens in 60–90 seconds](#judge-sitelens-in-6090-seconds)
  - [The failures SiteLens catches](#the-failures-sitelens-catches)
  - [Deterministic pipeline (`0.78` hold gate)](#deterministic-pipeline-078-hold-gate)
- [Zero-hallucination, privacy, and idempotency guarantees](#zero-hallucination-privacy-and-idempotency-guarantees)
- [Amber MCP server (6 tools)](#amber-mcp-server-6-tools)
  - [Connecting Amber (`stdio` and `streamable-http`)](#connecting-amber-stdio-and-streamable-http)
- [HTTP API](#http-api)
- [Benchmarks and verification suite](#benchmarks-and-verification-suite)
- [Configuration](#configuration)
- [Deployment (Render and Vercel)](#deployment-render-and-vercel)
- [Repository layout](#repository-layout)
- [What’s next (Round 2)](#whats-next-round-2)
- [Team and license](#team-and-license)

---

## What it is

SiteLens is a **grounded multimodal field verification workbench and headless MCP service** backed by SQLite truth tables for **Project Horizon (`PROJ-HORIZON-DC1`)** — plus any custom construction site JSON bundle imported live (BYOD).

From one capture (image, audio `.wav`/transcript, or tag query), SiteLens outputs:

- **Deterministic cited verdicts** (`WRONG_LOCATION_CRITICAL`, `VERIFIED_MATCH`, `SPEC_MISMATCH`, `SHORT_SHIPMENT_HOLD`, `WRONG_ITEM_HOLD`, `AMBIGUOUS_HANDOFF`, `UNMATCHED_FLAG`, `CONTAINS_AMBIGUITIES_REVIEW`, `ACTIONS_EXTRACTED`, `LOCATED`) backed strictly by indexed PO lines, CAD drawing coordinates, submittals, schedules, and warehouse racks
- **Side-by-side vector CAD floorplan pins** (`M-301` Observed vs `M-401` Specified) with interactive zoom inspection and pan/grid coordinates
- **Gate delivery diff tables** (`DeliveryDiffTable`) calculating exact per-line receipt ratios and negative/over variances with one-click OS&D notice clipboard export
- **Privacy-scrubbed Amber MCP receipts** signed with SHA-256 `evidence_hash`, model cost/token telemetry, and atomic idempotent human handoff confirmation locks

Generic LLM wrappers guess a PO number when glare hides two characters. SiteLens **never** guesses: low OCR quality (`< 0.78`), confidence below threshold, or multi-item ambiguity pauses execution at `NEEDS_HUMAN_REVIEW` and logs candidate options for operator or PM confirmation.

---

## Who it is for

- **Field Superintendents & Rigging Leads** — verify heavy chillers, switchgear, and standby generators against structural/MEP drawings (`M-301`, `M-401`, `YARD-01`) right on a phone or tablet before bolting hardware down.
- **Gate Receiving Clerks & Logistics Coordinators** — compare paper delivery slips against remaining open PO balances before signing a Bill of Lading (`PO-4422`) and draft an auditable OS&D claim in one click.
- **Project Managers & Commissioning Teams** — resolve ambiguous field decisions (`LP-2A` vs `LP-2B`), import custom project PO/drawing bundles via `Registry / Import project`, and audit every SHA-256 trail.
- **Kaya Amber (Track 01 / Multi-Agent Orchestrator)** — call all six SiteLens verification tools headlessly over official MCP (`stdio` or `streamable-http`) with identical `SiteLensResponse` schemas.

---

## Track 02 — Contextual Intelligence

Track 02 asks for an agent that knows **what is physically on site, what was said, and where equipment sits**, returning outputs a field worker can act on tomorrow while Amber relies on its structured contract. How SiteLens fulfills every requirement:

1. **Physical reality first:** Grounds visual captures (`ch4b_room302.png`, `gen01_yard.png`, `po4422_slip_short.png`, real uploaded nameplate photos) against CSI MasterFormat 2020 equipment specs and four vector SVG floorplan plates (`M-301.svg`, `M-401.svg`, `E-201.svg`, `YARD-01.svg`).
2. **Closed-world SQLite linker (`NO_MATCH -> UNMATCHED_FLAG`):** [`entity_linker.py`](backend/app/engine/entity_linker.py) searches strictly inside the active project’s indexed tables. Unknown equipment (`PMP-999`) flags `UNMATCHED_FLAG` rather than inventing a synthetic PO.
3. **Privacy-by-design (`privacy_audit`):** [`sanitizer.py`](backend/app/privacy/sanitizer.py) runs OpenCV Haar frontal face blurring on every uploaded image, strips EXIF bytes, scrubs personal names/emails/phones in both OCR boxes and caller hints into role IDs (`SUPT-01`, `DRIVER-ANON`, `PM-01`), and guarantees zero worker tracking.
4. **Identical Web + MCP Contract:** Every FastAPI endpoint and MCP tool routes through [`SiteLensService`](backend/app/service.py) and conforms to [`schemas/sitelens_response.schema.json`](schemas/sitelens_response.schema.json).

---

## Important links and surfaces

| Surface / Artifact | Where |
| --- | --- |
| **Landing & Walkthrough Preview (`/`)** | `http://127.0.0.1:3000/` ([page.tsx](web/src/app/page.tsx)) |
| **Interactive Live Workbench (`/workbench`)** | `http://127.0.0.1:3000/workbench` ([workbench/page.tsx](web/src/app/workbench/page.tsx)) |
| **User & Amber MCP Guide (`/docs`)** | `http://127.0.0.1:3000/docs` ([docs/page.tsx](web/src/app/docs/page.tsx)) |
| **Interactive 9-Slide Pitch Deck (`/pitch`)** | `http://127.0.0.1:3000/pitch` ([pitch/page.tsx](web/src/app/pitch/page.tsx)) |
| **FastAPI Health & OpenAPI Docs** | `http://127.0.0.1:8000/api/v1/health` · `http://127.0.0.1:8000/docs` ([main.py](backend/app/main.py)) |
| **Amber MCP Streamable HTTP Endpoint** | `http://127.0.0.1:8001/mcp` ([mcp_server.py](backend/app/mcp_server.py)) |
| **Response JSON Contract** | [`schemas/sitelens_response.schema.json`](schemas/sitelens_response.schema.json) |
| **Dataset Provenance (`Project Horizon`)** | [`data/project_horizon/SOURCES.md`](data/project_horizon/SOURCES.md) |
| **Pitch Script & 9-Slide Deck** | [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md) · [`PITCH_DECK.md`](PITCH_DECK.md) |
| **Live Deployed App / Video (Owner to fill)** | `[Add Vercel URL after deploy]` · `[Add YouTube/Loom URL]` |

---

## Screenshots and live walkthroughs

### Animated end-to-end `/workbench` walkthrough (real Chromium capture)

![Animated GIF walkthrough of SiteLens /workbench checking CH-4B placement, M-301 CAD sheet inspection, PO-4422 short delivery, and Level 2 site-walk disambiguation](web/public/videos/sitelens-workbench-demo.gif)

*(High-bitrate `MP4` and static poster are served at [`web/public/videos/sitelens-workbench-demo.mp4`](web/public/videos/sitelens-workbench-demo.mp4) and [`web/public/videos/sitelens-workbench-poster.png`](web/public/videos/sitelens-workbench-poster.png) directly on the landing hero preview section.)*

### Product views across desktop and `390px` mobile

| Landing Hero & Inspection Sheet (`/`) | Live Workbench — `CH-4B` Wrong-Floor Hold (`/workbench`) |
| :---: | :---: |
| ![SiteLens Landing Hero](assets/sitelens-landing-desktop.png) | ![SiteLens Live Workbench CH-4B Wrong Floor](assets/sitelens-desktop.png) |

| Gate Receiving Short-Shipment Diff (`PO-4422`) | User & Amber MCP Docs (`/docs`) |
| :---: | :---: |
| ![SiteLens PO-4422 Short Shipment Hold](assets/sitelens-po4422.png) | ![SiteLens Docs and MCP Tool Reference](assets/sitelens-docs.png) |

| Hackathon Pitch Deck — Evidence Slide (`/pitch`) | Mobile Field Capture (`390px`) |
| :---: | :---: |
| ![SiteLens Pitch Slide 8](assets/sitelens-pitch-slide8.png) | ![SiteLens 390px Mobile View](assets/sitelens-mobile.png) |

---

## Project Horizon reference plates

Four architectural site zones modeled across **Project Horizon (`PROJ-HORIZON-DC1`)**, each pinned directly to its SVG floorplan (`M-401`, `Gate B / PO-4422`, `E-201`, `YARD-01`) and `aspect-[16/9]` cards on `/`, `/docs`, and `/pitch`:

| Level 4 North Penthouse (`M-401 Grid C4` — `CH-4B`) | Gate B Receiving Courtyard (`PO-4422` Lug Kits) |
| :---: | :---: |
| ![Level 4 North Penthouse Mechanical Bay](web/public/images/chiller-bay-warm.jpg) | ![Gate B Receiving Bay](web/public/images/gate-receiving-daylight.jpg) |

| Level 2 Electrical Room (`E-201` — `LP-2A` / `LP-2B`) | North Generator Yard Pad 01 (`YARD-01` — `GEN-01` / `PO-4421`) |
| :---: | :---: |
| ![Level 2 Electrical Panel Room](web/public/images/electrical-panel-room-warm.jpg) | ![North Generator Yard Pad 01](web/public/images/generator-yard-warm.jpg) |

---

## Built with

| Layer | Technology | Role in SiteLens |
| --- | --- | --- |
| **Frontend UI** | Next.js 15, React 19, TypeScript, Tailwind CSS | 4-route Hallmark **Coral** stationery UI (`/`, `/workbench`, `/docs`, `/pitch`) featuring General Sans & Geist Mono |
| **Interactive Workbench** | `<SiteLensWorkbench>`, `<FloorplanOverlay>`, `<DeliveryDiffTable>` | Drag/drop capture, zoomable SVG drawing plates, PO receipt bars, human handoffs, and BYOD import |
| **Backend API** | FastAPI + Pydantic v2 (`uvicorn`) | REST upload & JSON endpoints on port `8000` with bearer key support, rate limiting, and CSP sandboxed SVGs |
| **MCP Server** | Official `mcp` Python SDK (`MCPServer`) | Exposes all 6 verified tools to Kaya Amber over `stdio` and `streamable-http` (`:8001/mcp`) |
| **Local OCR / Vision** | `rapidocr-onnxruntime` (`rapidocr-en-v4`) | Zero-cost offline bounding-box extraction from nameplates and packing slips (`$0.00/run`) |
| **Optional Hybrid VLM** | Google Gemini (`gemini-3.5-flash-lite`) | Multimodal extraction bounded by an `8000 ms` `HttpOptions` timeout with automatic local fallback |
| **Privacy Filter** | `opencv-python-headless` + Pillow + regex scrubber | Local Haar frontal face blur, EXIF stripping, and synthetic role ID redaction (`SUPT-01`, `DRIVER-ANON`) |
| **Ground-Truth DB** | SQLite (WAL mode) | Indexed `projects`, `zones`, `po_lines`, `submittals`, `schedule`, `warehouse`, `handoffs`, and `audit_ledger` |
| **Verification & QA** | `pytest`, `mypy --strict`, `ruff`, `vitest`, Playwright, `100x` | 38 backend tests, 11 RTL component specs, live Chromium E2E across all 4 routes, and formal invariant tracking |

---

## Prerequisites

- **Python 3.11+**
- **Node.js 20+** and `npm`
- **Optional for recording/video work:** `ffmpeg` on `PATH`
- **Optional Hybrid VLM Mode:** Google `GEMINI_API_KEY` (`local` mode works completely offline at `$0.00` without an API key)

---

## Quick start

```powershell
# 1. Create Python virtual environment and install backend + dev dependencies
python -m venv --system-site-packages .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item .env.example .env

# 2. Seed Project Horizon SQLite database (auto-runs on first boot too)
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m app.db.seed

# 3. Install frontend dependencies & Playwright Chromium
cd web
npm install
npx playwright install chromium
cd ..

# 4. Launch FastAPI (:8000) + Next.js (:3000/workbench) in one command
.\run.ps1
```

Open:
- **Landing & Walkthrough Preview:** `http://127.0.0.1:3000/`
- **Interactive Workbench:** `http://127.0.0.1:3000/workbench`
- **User & MCP Reference:** `http://127.0.0.1:3000/docs`
- **9-Slide Pitch Deck:** `http://127.0.0.1:3000/pitch`
- **FastAPI Health:** `http://127.0.0.1:8000/api/v1/health`

To start the **Amber MCP server** over streamable HTTP (`:8001/mcp`):

```powershell
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m app.mcp_server --transport streamable-http --host 127.0.0.1 --port 8001
```

---

## Judge SiteLens in 60–90 seconds

### Option A — Live Browser Walkthrough (`/workbench`)

1. Open `http://127.0.0.1:3000/workbench`. **Chiller CH-4B in Room 302** runs automatically and flags **`WRONG_LOCATION_CRITICAL`** with `M-301` (`FOUND HERE`) beside `M-401` (`SPECIFIED SPOT`). Click **Inspect M-301 full drawing** to pan/zoom the CAD plate.
2. Click **Gate B slip PO-4422** -> **`SHORT_SHIPMENT_HOLD`** (`LUG-KIT-400A` `-2 SHORT`, `67%` receipt bar). Click **Copy OS&D hold** for the claim text.
3. Click **Level 2 site-walk memo** -> **`CONTAINS_AMBIGUITIES_REVIEW`** (`0.68 < 0.78`). Confirm **LP-2A Lighting Panel** and re-test idempotency — replaying the same `idempotency_key` never creates duplicate ledger rows.
4. Click **Blurry nameplate hold** -> **`AMBIGUOUS_HANDOFF`** (`conf = 0.05`) and **Unknown pump PMP-999** -> **`UNMATCHED_FLAG`** (zero invented POs).
5. Expand **Amber MCP Contract Output** at the bottom of any result to inspect the live PII-scrubbed JSON + SHA-256 `evidence_hash`.

### Option B — Reproducible Terminal & MCP Checks

```powershell
# Run all 7 deterministic scenarios + latency/confidence assertions
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m app.db.benchmark

# Verify formal invariants, security, privacy, and live MCP stdio handshake
.\.venv\Scripts\python.exe -m pytest backend/tests -v
```

---

### The failures SiteLens catches

- **Wrong-floor placement (`CH-4B`):** Serial `U26K04812` links deterministically to `PO-4419 Line 3` (`L4-PENTHOUSE-N`), while photo room context reads `L3-PLANT-302`. SiteLens halts rigging immediately (`HOLD_INSTALL`) before concrete anchors are drilled.
- **Gate short shipment (`PO-4422`):** Packing slip delivers `4` of `6` remaining `400A Neutral Lug Kits` (`SQD-NLK-400`). SiteLens refuses BOL sign-off (`HOLD_GATE_BOL_SIGNOFF`) with `-2` variance math.
- **Unreadable glare (`glare_unreadable.png`) & missing tags (`PMP-999`):** Confidence `0.05` escalates to `AMBIGUOUS_HANDOFF`; unindexed `PMP-999` returns `UNMATCHED_FLAG`.
- **Site-walk panelboard tie (`LP-2A` vs `LP-2B`):** Confidence `0.68` triggers two human confirmation choices rather than silently guessing panel A or B.

---

### Deterministic pipeline (`0.78` hold gate)

```mermaid
flowchart LR
    C["Field Capture (Photo, Packing Slip, WAV/Note, Tag)"] --> P["PrivacySanitizer (OpenCV Face Blur, EXIF Strip, PII Regex)"]
    P --> E["Extractors (RapidOCR + optional Gemini Flash Lite w/ 8s Timeout)"]
    E --> L["Deterministic EntityLinker (SQLite PO, Drawing, Submittal, Rack)"]
    L --> G{"Confidence >= 0.78 and Unique Match?"}
    G -- Yes --> V["Cited Verdict (VERIFIED / WRONG_LOCATION / SHORT_SHIPMENT)"]
    G -- No / Tie / Missing --> H["Escalation Gate (AMBIGUOUS_HANDOFF / UNMATCHED_FLAG)"]
    H --> I["Idempotent resolve_human_handoff (idempotency_key UNIQUE Lock)"]
    V --> R["SiteLensResponse JSON + SHA-256 evidence_hash (REST & MCP)"]
    I --> R
```

---

## Zero-hallucination, privacy, and idempotency guarantees

| Invariant | Enforcement Rule | Implementation |
| --- | --- | --- |
| **Zero-guess threshold** | `confidence < 0.78` or tied entity scores escalate to `NEEDS_HUMAN_REVIEW` | [`confidence.py`](backend/app/engine/confidence.py), [`delivery_reconciler.py`](backend/app/engine/delivery_reconciler.py) |
| **Closed-world PO lookup** | No fuzzy/LLM guessing beyond SQLite index + strict 1-char serial tie-break | [`entity_linker.py`](backend/app/engine/entity_linker.py) |
| **Face & EXIF sanitization** | OpenCV Haar frontal face blur + lossless PNG re-encode strip camera metadata | [`sanitizer.py`](backend/app/privacy/sanitizer.py) |
| **Text & hint PII scrubbing** | OCR boxes, audio text, `po_number_hint`, tags, and actor IDs scrubbed to role tokens | [`sanitizer.py`](backend/app/privacy/sanitizer.py), [`spatial_checker.py`](backend/app/engine/spatial_checker.py) |
| **Atomic idempotency lock** | `BEGIN IMMEDIATE` + `UNIQUE idempotency_key` prevents duplicate write receipts | [`store.py`](backend/app/db/store.py) |

---

## Amber MCP server (6 tools)

Implemented in [`backend/app/mcp_server.py`](backend/app/mcp_server.py), calling the exact same `SiteLensService` instance as the REST API:

| MCP Tool | Arguments | Verified Output Behavior |
| --- | --- | --- |
| `verify_site_equipment` | `project_id`, `image_path_or_b64`, `observed_zone_hint?`, `qr_text?` | `WRONG_LOCATION_CRITICAL`, `VERIFIED_MATCH`, `SPEC_MISMATCH`, `AMBIGUOUS_HANDOFF`, `UNMATCHED_FLAG` + SVG sheet coordinates |
| `reconcile_gate_delivery` | `project_id`, `slip_image_path_or_b64`, `po_number_hint?`, `driver_id?` | `SHORT_SHIPMENT_HOLD`, `WRONG_ITEM_HOLD`, `DELIVERY_COMPLETE`, `AMBIGUOUS_HANDOFF` + line-by-line variance table |
| `process_site_walk_audio` | `project_id`, `audio_path_or_b64`, `speaker_role?` | `CONTAINS_AMBIGUITIES_REVIEW`, `ACTIONS_EXTRACTED`, `NO_SYSTEM_ENTITIES_FOUND` + `[mm:ss]` schedule deltas |
| `locate_material` | `project_id`, `query_tag_or_serial` | `LOCATED`, `AMBIGUOUS_HANDOFF`, `UNMATCHED_FLAG` + warehouse rack coordinates & target CAD zone |
| `resolve_human_handoff` | `handoff_id`, `selected_entity_id`, `decision`, `idempotency_key`, `reviewer_role?`, `notes?` | `HANDOFF_RESOLVED` confirmation receipt (`created_new` indicates replay vs fresh commit) |
| `list_projects` | *(none)* | Lists indexed SQLite construction projects with zone counts, PO line counts, and open handoff totals |

### Connecting Amber (`stdio` and `streamable-http`)

**`stdio` MCP client configuration:**

```json
{
  "mcpServers": {
    "sitelens": {
      "command": "<repo-root>/.venv/Scripts/python.exe",
      "args": ["-m", "app.mcp_server", "--transport", "stdio"],
      "cwd": "<repo-root>/backend",
      "env": {
        "PYTHONPATH": "<repo-root>/backend",
        "SITELENS_MODE": "local"
      }
    }
  }
}
```

Or connect via **`streamable-http`** to `http://127.0.0.1:8001/mcp` using `--transport streamable-http --host 127.0.0.1 --port 8001`.

---

## HTTP API

Implemented in [`backend/app/main.py`](backend/app/main.py) on port `8000`:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/health` | SQLite connectivity check, active mode (`local` / `hybrid`), indexed project count |
| `GET` | `/api/v1/projects` | List all indexed projects in SQLite |
| `POST` | `/api/v1/projects/import` | Validate and import a custom construction project bundle (zones, PO lines, schedule, warehouse) |
| `GET` | `/api/v1/project/{project_id}/overview` | Fetch zones, PO lines, schedule activities, racks, open handoffs, and audit ledger |
| `GET` | `/api/v1/floorplans/{filename}` | Serve CSP-sandboxed architectural SVG plate (`M-301.svg`, `M-401.svg`, `E-201.svg`, `YARD-01.svg`) |
| `GET` | `/api/v1/fixtures/{filename}` | Serve seeded Project Horizon fixture images and audio (`.png` / `.wav`) |
| `POST` | `/api/v1/verify-equipment` | JSON payload equipment verification (`image_path_or_b64`, hints) |
| `POST` | `/api/v1/verify-equipment/upload` | Multipart image upload equipment verification (`<= 10 MB`) |
| `POST` | `/api/v1/reconcile-delivery` | JSON gate packing-slip reconciliation |
| `POST` | `/api/v1/reconcile-delivery/upload` | Multipart packing-slip upload (`<= 10 MB`) |
| `POST` | `/api/v1/process-site-walk` | JSON/base64 site-walk audio or transcript extraction |
| `POST` | `/api/v1/process-site-walk/upload` | Multipart RIFF/WAVE (`.wav`) upload extraction (`<= 25 MB`) |
| `GET` | `/api/v1/locate-material` | Locate staging rack and target CAD sheet (`query`, `project_id`) |
| `POST` | `/api/v1/resolve-handoff` | Idempotently resolve an open human handoff |
| `POST` | `/api/v1/demo/{scenario_id}` | Execute any of the 6 seeded Project Horizon demo fixtures live |

---

## Benchmarks and verification suite

Measured on local hardware (Windows 11 CPU in `local` mode via `python -m app.db.benchmark`, **7/7 scenarios passing**):

| Scenario | Tool | Models | Verdict | Confidence | Latency | Cost / Run |
| --- | --- | --- | --- | ---: | ---: | ---: |
| `ch4b_wrong_floor` | `verify_site_equipment` | `rapidocr-en-v4` + linker | `WRONG_LOCATION_CRITICAL` | `0.9644` | `3,424 ms` | `$0.0000` |
| `gen01_verified` | `verify_site_equipment` | `rapidocr-en-v4` + linker | `VERIFIED_MATCH` | `0.9624` | `2,236 ms` | `$0.0000` |
| `po4422_short_delivery` | `reconcile_gate_delivery` | `rapidocr-en-v4` + linker | `SHORT_SHIPMENT_HOLD` | `0.8677` | `5,698 ms` | `$0.0000` |
| `glare_ambiguous` | `verify_site_equipment` | `rapidocr-en-v4` + linker | `AMBIGUOUS_HANDOFF` | `0.0500` | `683 ms` | `$0.0000` |
| `pmp999_unmatched` | `verify_site_equipment` | `rapidocr-en-v4` + linker | `UNMATCHED_FLAG` | `0.2469` | `3,035 ms` | `$0.0000` |
| `sitewalk_audio` (`LP-2A`/`2B`) | `process_site_walk_audio` | `local-wav-stt-v1` + linker | `CONTAINS_AMBIGUITIES_REVIEW` | `0.6800` | `1 ms` | `$0.0000` |
| `locate_swb_m1` | `locate_material` | `deterministic-entity-linker-v1` | `LOCATED` | `0.9600` | `1 ms` | `$0.0000` |

*Optional Hybrid Mode:* Setting `SITELENS_MODE=hybrid` + `GEMINI_API_KEY` enables `gemini-3.5-flash-lite` (`$0.10` / 1M input tokens, `$0.40` / 1M output tokens, `8000 ms` request timeout) adding `~$0.00014`–`$0.00018` per VLM call alongside RapidOCR and automatic local fallback.

### Automated Verification Commands

```powershell
# Backend lint, strict types (24 files), and 38 tests (82% coverage, incl. MCP stdio + security)
.\.venv\Scripts\python.exe -m ruff check backend
.\.venv\Scripts\python.exe -m mypy backend/app --strict
.\.venv\Scripts\python.exe -m pytest backend/tests -v

# Frontend types, lint (0 warnings), 11 Vitest specs, production build, & Playwright E2E
cd web
npx tsc --noEmit
npm run lint
npm test
npm run build
npm run test:e2e
```

---

## Configuration

See [`.env.example`](.env.example).

| Variable | Default | Purpose |
| --- | --- | --- |
| `SITELENS_MODE` | `local` | `local` (RapidOCR offline `$0.00`) or `hybrid` (`Gemini Flash Lite` + RapidOCR) |
| `GEMINI_API_KEY` | *(empty)* | Optional Gemini API key required only when `SITELENS_MODE=hybrid` |
| `GEMINI_VISION_MODEL` | `gemini-3.5-flash-lite` | Vision model for hybrid photo/slip extraction (`8000 ms` timeout) |
| `GEMINI_AUDIO_MODEL` | `gemini-3.5-flash-lite` | Audio model for hybrid walkdown transcription (`8000 ms` timeout) |
| `SITELENS_DB_PATH` | `data/sitelens.db` | SQLite database file path |
| `SITELENS_HOST` / `SITELENS_PORT` | `127.0.0.1` / `8000` | FastAPI listen address & port |
| `SITELENS_CORS_ORIGINS` | `http://127.0.0.1:3000,http://localhost:3000` | Comma-separated allowed CORS origins |
| `SITELENS_API_KEY` | *(unset)* | Optional Bearer token required on `/api/v1/*` routes when configured |
| `SITELENS_RATE_LIMIT_RPM` | `120` | Sliding-window requests per minute per client IP (`0` disables) |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:8000` | Backend base URL used by Next.js UI |

---

## Deployment (Render and Vercel)

- **Backend ([`Dockerfile`](Dockerfile), [`render.yaml`](render.yaml)):** Deploy the repository root as a Docker web service. The container seeds `data/sitelens.db`, exposes `/api/v1/health`, and supports Render or Railway with `SITELENS_CORS_ORIGINS` set to your Vercel frontend origin.
- **Frontend ([`web/vercel.json`](web/vercel.json)):** Import the `web/` root directory on Vercel and set `NEXT_PUBLIC_API_URL` to your deployed FastAPI URL.

---

## Repository layout

```text
backend/
  app/
    main.py                FastAPI HTTP API + security headers + rate limits + CORS
    mcp_server.py          Official 6-tool MCP server (stdio & streamable-http)
    service.py             Shared business facade used by REST and MCP
    config.py              Runtime env settings & token pricing table
    engine/                Deterministic spatial checker, delivery reconciler, sitewalk mapper, linker, confidence gate
    extractors/            RapidOCR, WAV/sidecar parser, Gemini 8s-timeout adapters
    privacy/sanitizer.py   OpenCV Haar face blur, EXIF strip, PII regex & role scrubber
    db/store.py            SQLite WAL store, BYOD import, atomic idempotent handoffs
  tests/                   38 pytest specs (unit, security, API contracts, live MCP stdio)
web/
  src/app/
    page.tsx               Landing hero, animated walkthrough preview (/#workbench), 2x2 plates, FAQ
    workbench/page.tsx     Dedicated live interactive verification workbench (/workbench)
    docs/page.tsx          User & 6-tool Amber MCP documentation (/docs)
    pitch/page.tsx         Interactive 9-slide Track 02 pitch deck (/pitch)
    icon.svg / tokens.css  Hallmark Coral theme tokens & brand emblem
  src/components/          SiteLensWorkbench, FieldCapture, FloorplanOverlay, DeliveryDiffTable, SiteWalkLedger, ProjectRegistryDialog
  public/images/           4 Daylight architectural site plates
  public/videos/           Recorded MP4, animated GIF, and poster frame of live /workbench
  tests/                   11 Vitest specs + Playwright E2E across all 4 routes & mobile
data/project_horizon/      Synthetic 12MW Tier-III Data Center (POs, 6 zones, 4 SVGs, fixtures, sources)
schemas/                   Shared SiteLensResponse JSON Schema contract
assets/                    Fresh desktop, workbench, PO-4422, docs, pitch, and 390px mobile screenshots
```

---

## What’s next (Round 2)

- Subscribe to Kaya Amber’s live project graph plus Procore / Autodesk BIM webhooks for real-time submittal & drawing sync.
- Stream smart-glasses RTSP frames from mechanical penthouse walks directly into `verify_site_equipment`.
- Expand CSI MasterFormat Divisions 23 and 26 equipment libraries and batch PO receiving workflows.

---

## Team and license

- `[Member 1 Name]` — `[College / Company]` *(Backend, MCP Server & Entity Linker)*
- `[Member 2 Name]` — `[College / Company]` *(Hallmark Coral UI, Workbench & CAD Overlay)*
- `[Member 3 Name]` — `[College / Company]` *(Project Horizon Dataset, QA & Pitch)*

MIT License. See [LICENSE](./LICENSE).
