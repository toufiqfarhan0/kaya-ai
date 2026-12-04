# SiteLens: contextual intelligence for Amber

**Amber's eyes and ears on the job site.** SiteLens verifies equipment placement against drawings and POs, catches gate short-shipments before BOL sign-off, and turns site-walk voice memos into cited procurement records.

Built for **Kaya AI Grand Challenge: The Dawn of Superintelligence (Edition 2)**, Track 02 (Contextual Intelligence).

> Links: Live Demo (`[Add Vercel URL after deploy]`) · Demo Video (`[Add YouTube/Loom URL]`) · Pitch Deck ([PITCH_DECK.md](./PITCH_DECK.md)) · Demo Script ([DEMO_SCRIPT.md](./DEMO_SCRIPT.md))

![SiteLens desktop cockpit showing Chiller CH-4B wrong-floor catch](./assets/sitelens-desktop.png)

---

## The problem

On hyperscale data center builds, field crews and gate receivers make hundreds of physical checks daily without opening six disconnected ERP, BIM, and PDF tools:
- Wrong-floor installs: A crew cranes a `Trane CGAM-120` chiller (`CH-4B`) into Level 3 Plant Room 302. `PO-4419 Line 3` and Drawing `M-401` specify Level 4 North Penthouse, creating \$50k+ in crane rework if bolted down first.
- Unverified gate deliveries: A truck unloads at Gate B and the Bill of Lading (BOL) is signed while `2x 400A Neutral Lug Kits` remain short against `PO-4422`.
- Lost verbal decisions: Crucial site-walk updates stay inside voice notes or fail to flag ambiguous equipment references (`LP-2A` vs `LP-2B`).

## What SiteLens does

1. **Spatial equipment verification (`verify_site_equipment`):** Snap a photo of an equipment nameplate and room placard. `PrivacySanitizer` blurs detected faces, `RapidOCR` plus optional Gemini Vision extracts serial/tag/model, and deterministic `EntityLinker` checks SQLite POs, submittals, and SVG floorplans (`M-301` vs `M-401`).
2. **Gate delivery packing-slip reconciler (`reconcile_gate_delivery`):** Reconciles delivered line counts against open PO quantities before BOL signature and drafts OS&D (Over, Short & Damaged) claims.
3. **Privacy-safe site-walk voice ledger (`process_site_walk_audio`):** Scrubs personal names to synthetic role IDs (`SUPT-01`, `DRIVER-ANON`) and extracts `[mm:ss]` schedule updates. When phrasing matches multiple panels (`LP-2A` vs `LP-2B`), SiteLens halts for confirmation instead of guessing.
4. **Warehouse and laydown locator (`locate_material`):** Finds exact rack/bay staging coordinates, target install zone SVG sheets, and linked schedule activity.
5. **Idempotent human handoff (`resolve_human_handoff`):** Resolves `AMBIGUOUS_HANDOFF` / `CONTAINS_AMBIGUITIES_REVIEW` items with unique `idempotency_key` protection and SHA-256 `evidence_hash` audit receipts.
6. **Project index lookup (`list_projects`):** Lists active SQLite job sites with zone counts, PO line counts, and open handoff totals.

---

## Architecture

```text
[Mobile Web Field Capture / Cockpit (Next.js + TS)]
                        │  REST (/api/v1/*)
                        ▼
[FastAPI Gateway] ◄───► [Shared SiteLensService] ◄───► [Official MCP Server (stdio / HTTP)] (Amber)
                                │
          ┌─────────────────────┼─────────────────────┐
          ▼                     ▼                     ▼
  PrivacySanitizer     RapidOCR / Gemini 3.5     Deterministic EntityLinker
 (Face Blur & PII)    (Vision / Audio STT)    (POs, Drawings, Schedule)
                                │
                                ▼
                    [SQLite Truth & Audit Store]
```

---

## Quick start (one-command local run)

### Prerequisites
- Python 3.11+
- Node.js 20+ (`npm`)

### Setup and launch (Windows PowerShell)
```powershell
# 1. Create virtual environment & install backend + dev tools
python -m venv --system-site-packages .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item .env.example .env

# 2. Install frontend dependencies
cd web; npm install; cd ..

# 3. Run FastAPI (:8000) + Next.js (:3000/?demo=1) in one command
.\run.ps1
```
Open **`http://127.0.0.1:3000/?demo=1`** in desktop or mobile view to run all 6 live **Project Horizon** scenarios in one click.

---

## Connecting Amber via MCP

SiteLens runs as an official **Model Context Protocol (MCP)** server (`backend/app/mcp_server.py`) exposing 6 typed tools (`verify_site_equipment`, `reconcile_gate_delivery`, `process_site_walk_audio`, `locate_material`, `resolve_human_handoff`, and `list_projects`) backed by [schemas/sitelens_response.schema.json](schemas/sitelens_response.schema.json).

Example MCP client config (`stdio`):
```json
{
  "mcpServers": {
    "sitelens": {
      "command": "C:\\Users\\toufi\\Desktop\\kaya-ai\\.venv\\Scripts\\python.exe",
      "args": ["-m", "app.mcp_server", "--transport", "stdio"],
      "cwd": "C:\\Users\\toufi\\Desktop\\kaya-ai\\backend",
      "env": {
        "PYTHONPATH": "C:\\Users\\toufi\\Desktop\\kaya-ai\\backend",
        "SITELENS_MODE": "local"
      }
    }
  }
}
```
*(Set `SITELENS_MODE=hybrid` and `GEMINI_API_KEY=...` in `.env` to enable `gemini-3.5-flash-lite` multimodal extraction alongside local `RapidOCR` with automatic local fallback.)*

---

## Models, measured latency, and cost

Measured directly via `python -m app.db.benchmark` in default `local` mode (CPU, steady-state after OCR initialization):

| Scenario | MCP Tool | Models Used | Verdict | Confidence | Local Latency | Cost / Run |
|---|---|---|---|---:|---:|---:|
| Chiller `CH-4B` in Room 302 | `verify_site_equipment` | `rapidocr-en-v4`, `deterministic-entity-linker-v1` | `WRONG_LOCATION_CRITICAL` | `0.9644` | `3,424 ms` | `$0.0000` |
| Generator `GEN-01` Yard Pad | `verify_site_equipment` | `rapidocr-en-v4`, `deterministic-entity-linker-v1` | `VERIFIED_MATCH` | `0.9624` | `2,236 ms` | `$0.0000` |
| Gate B Slip `PO-4422` (`4` of `6`) | `reconcile_gate_delivery` | `rapidocr-en-v4`, `deterministic-entity-linker-v1` | `SHORT_SHIPMENT_HOLD` | `0.8677` | `5,698 ms` | `$0.0000` |
| Glare / Blurry Nameplate | `verify_site_equipment` | `rapidocr-en-v4`, `deterministic-entity-linker-v1` | `AMBIGUOUS_HANDOFF` | `0.0500` | `683 ms` | `$0.0000` |
| Unknown Pump `PMP-999` | `verify_site_equipment` | `rapidocr-en-v4`, `deterministic-entity-linker-v1` | `UNMATCHED_FLAG` | `0.2469` | `3,035 ms` | `$0.0000` |
| Site-Walk Memo (`LP-2A`/`2B`) | `process_site_walk_audio` | `local-wav-stt-v1`, `deterministic-entity-linker-v1` | `CONTAINS_AMBIGUITIES_REVIEW` | `0.6800` | `1 ms` | `$0.0000` |
| Warehouse Query `SWB-M1` | `locate_material` | `deterministic-entity-linker-v1` | `LOCATED` | `0.9600` | `1 ms` | `$0.0000` |

*Optional Hybrid Mode:* Enabling `gemini-3.5-flash-lite` (`$0.10` / 1M input tokens, `$0.40` / 1M output tokens) adds `~$0.00014`–`$0.00018` per image/audio inspection and measures ~`2.4s–10.6s` end-to-end depending on VLM round-trip time.

---

## Synthetic dataset and privacy controls

- All records in `data/project_horizon/` model a synthetic 12MW Tier-III Data Center (**Project Horizon**, `PROJ-HORIZON-DC1`) using public CSI MasterFormat 2020 divisions and OEM specs (Trane CGAM-120, Schneider Square D QED-2 / NQ, Caterpillar C32). [data/project_horizon/SOURCES.md](data/project_horizon/SOURCES.md) documents full provenance.
- OpenCV Haar cascades (`haarcascade_frontalface_default.xml`) blur detected worker faces in `backend/app/privacy/sanitizer.py` before storage or VLM calls. Regex and actor scrubbers replace worker names, emails, and phone numbers with role tokens (`SUPT-01`, `DRIVER-ANON`, `PM-01`).

---

## Verification suite

```powershell
# Backend lint, strict typing, and 38-test suite (82% coverage, incl. live MCP stdio)
.\.venv\Scripts\python.exe -m ruff check backend
.\.venv\Scripts\python.exe -m mypy backend/app --strict
.\.venv\Scripts\python.exe -m pytest backend/tests --cov=app --cov-report=term-missing -v

# Benchmark all 7 scenarios
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m app.db.benchmark

# Frontend type check, lint, unit tests, production build, and Playwright E2E
cd web
npx tsc --noEmit
npm run lint
npm test
npm run build
npm run test:e2e
```

---

## Screenshots

| Desktop Superintendent & Amber Cockpit (`1440px`) | Mobile Field View (`390px`) |
|---|---|
| ![Desktop Cockpit](./assets/sitelens-desktop.png) | ![Mobile Field View](./assets/sitelens-mobile.png) |

---

## Deployment setup (Vercel, Render, or Railway)

- Backend (`Dockerfile` and `render.yaml`): deploy the root repository as a Docker web service. The image seeds `data/sitelens.db` on build and exposes `/api/v1/health`.
- Frontend (`web/vercel.json`): import `web/` on Vercel and set `NEXT_PUBLIC_API_URL` to your deployed backend URL.

---

## What's next

- Connect directly to Kaya Amber's live project graph and Procore or Autodesk BIM webhooks in Round 2.
- Add smart-glasses RTSP frame sampling for continuous warehouse and plant-room walk verification.
- Expand equipment catalog coverage across CSI Divisions 23 and 26.

---

## Team

- `[Member 1 Name]` — `[College / Company]` (`Backend, MCP & Entity Linker`)
- `[Member 2 Name]` — `[College / Company]` (`Frontend Field UI & Floorplan Overlay`)
- `[Member 3 Name]` — `[College / Company]` (`Dataset, QA & Pitch`)

---

## License

MIT License. See [LICENSE](./LICENSE).
