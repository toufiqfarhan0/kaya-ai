<p align="center">
  <a href="#four-checks-one-truth"><img src="web/public/videos/sitelens-workbench-demo.gif" alt="SiteLens: Amber's contextual eyes and ears on the job site — whole-site Chromium walkthrough across Landing, Live Workbench, Docs, and Pitch Deck" width="100%"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Kaya%20Grand%20Challenge-Track%2002%20Contextual%20Intelligence-F06A3D?style=for-the-badge&labelColor=141413" alt="Kaya AI Grand Challenge Track 02">
  <img src="https://img.shields.io/badge/Amber%20MCP-7%20Tools-141413?style=for-the-badge&labelColor=57534E" alt="7 Amber MCP Tools">
  <img src="https://img.shields.io/badge/Local%20OCR-%240.00%20%2F%20run-2E7D32?style=for-the-badge&labelColor=141413" alt="Local OCR $0.00/run">
  <img src="https://img.shields.io/badge/100x%20verify-4%2F4%20invariants%20hold-1D4ED8?style=for-the-badge&labelColor=141413" alt="4 of 4 verified invariants holding">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-FAF9F5?style=for-the-badge&labelColor=141413" alt="MIT license"></a>
</p>

<p align="center">
  <b><a href="#four-checks-one-truth">▶ Four live checks</a></b>
  &nbsp;·&nbsp; <a href="#what-it-does">What it does</a>
  &nbsp;·&nbsp; <a href="#by-the-numbers">By the numbers</a>
  &nbsp;·&nbsp; <a href="#how-it-works">How it works</a>
  &nbsp;·&nbsp; <a href="#run-it-yourself">Run it</a>
  &nbsp;·&nbsp; <a href="#repo-map">Repo map</a>
  &nbsp;·&nbsp; <a href="./PITCH_DECK.md">Pitch deck</a>
</p>

<br>

> **"Chiller CH-4B is bolted down in Room 302. Wait — Drawing M-401 puts it on Level 4."**<br>
> By the time someone cross-checks six PDFs, the submittal, and the PO line, the crane is gone and rework costs **\$50,000+** plus weeks of schedule slip.

**SiteLens** is **Amber’s contextual eyes and ears on the job site**, built for **Kaya AI Grand Challenge: The Dawn of Superintelligence (Edition 2) — Track 02: Contextual Intelligence**.

Think of it in simple terms: **Amber already holds every office spreadsheet** (Purchase Orders, Submittals, Building Drawings, Schedules, and Warehouse lists), **but she cannot see or hear the construction site.** SiteLens gives Amber physical sight and hearing—snap an equipment nameplate, packing slip, or site-walk voice memo, and SiteLens blurs worker faces locally with OpenCV, extracts text via offline `RapidOCR` (+ optional `gemini-3.5-flash-lite`), links strictly against SQLite truth tables, stops below `0.78` confidence to ask a human instead of guessing, and returns cited SHA-256 receipts (`SiteLensResponse`) identically over REST and a 7-tool **Model Context Protocol (MCP)** server for Amber.

<br>

## Four checks, one truth *(Live Samples Category)*

<a href="#how-anyone-can-use-it"><img src="assets/sitelens-workflows.png" alt="Four live SiteLens workbench workflows: CH-4B spatial hold, PO-4422 gate delivery shortage, LP-2A/LP-2B site-walk disambiguation, and SWB-M1 warehouse rack locate with zone context." width="100%"></a>

<sub>Real Chromium captures from <a href="http://127.0.0.1:3000/workbench"><code>/workbench</code></a> running the seeded <b>Live Samples Category</b> on Project Horizon (<code>PROJ-HORIZON-DC1</code>) — zero confidential data, all results backed live by FastAPI + SQLite.</sub>

## How anyone can use it *(Live Samples vs. Real Photos & Google Search)*

SiteLens works both for **instant evaluation (Live Samples Category)** and for **any real job-site photo or delivery slip** (`PNG`, `JPEG`, `WEBP`, or `MPO`, up to `10 MB`):

1. **Test immediately with Live Samples (`Project Horizon`):** Open [`/workbench`](http://127.0.0.1:3000/workbench) and click any preset card (**Chiller CH-4B in Room 302**, **Gate B slip PO-4422**, **Level 2 site-walk memo**, **Generator GEN-01**, **Blurry nameplate**, or **Unknown pump PMP-999**) — or run **Locate (`SWB-M1` / `LP-2A`)**.
2. **Test real photos from a phone camera or Google Images:** Search Google Images for e.g. `"Trane chiller nameplate"`, `"Caterpillar generator nameplate"`, `"HVAC data plate"`, or `"construction packing slip example"`, then choose one of two paths:
   - **Upload directly to Project Horizon (see zero-hallucination protection):** If a photo’s serial/tag is not in Project Horizon’s POs, SiteLens refuses to invent a match and flags `Unknown Equipment — Flag for PM` (`UNMATCHED_FLAG`).
   - **Test end-to-end with your own site (`+ Import project → Quick-add jobsite form`):** Type the tag/model/room from your real Google/camera photo in the guided 15-second form (no JSON required), switch to your project, and upload the photo — SiteLens matches it when the room hint matches, or triggers **`WRONG_LOCATION_CRITICAL`** if you enter a wrong room!

## What it does

<table>
<tr>
<th width="50%" align="left">In the field, on any phone or desktop</th>
<th width="50%" align="left">For Kaya Amber, over MCP & REST</th>
</tr>
<tr valign="top">
<td>

- **Verify gear before bolting:** upload or snap a chiller/generator/panelboard nameplate; see side-by-side SVG sheets (`M-301` Observed vs `M-401` Specified), submittal requirements (`key_specs`), and plain-English **Who / When / Action** crew instructions
- **Catch short deliveries at the gate:** reconcile paper packing slips (`PO-4422`) against remaining open quantities with per-line receipt bars and one-click OS&D claim export
- **Turn site-walk memos into schedule updates:** drop `.wav` audio, pick a quick-note preset, or use voice dictation — SiteLens extracts `[mm:ss]` schedule deltas and pauses on ambiguous panels (`LP-2A` vs `LP-2B`)
- **Find staging racks & zone context:** query any tag, PO, or unstaged item (`SWB-M1`, `LP-2A`) to see rack coordinates, install room pins, and **"What else is here & planned next"**
- **Zero-JSON project onboarding:** import a custom construction site using the guided **Quick-add jobsite form**, template, or `.json` file

</td>
<td>

- **7 identical MCP tools + REST endpoints:** `verify_site_equipment`, `reconcile_gate_delivery`, `process_site_walk_audio`, `locate_material`, `resolve_human_handoff`, `get_zone_context`, and `list_projects` (`stdio` & `streamable-http` on `:8001/mcp`)
- **Closed-world SQLite linking:** searches strictly inside the active project’s indexed PO lines, submittals, schedules, and drawings — unknown items (`PMP-999`) return `UNMATCHED_FLAG` instead of inventing a PO
- **Local privacy filter:** OpenCV Haar frontal + profile face blur, lossless EXIF byte stripping, and name/email/phone scrubbing to role tokens (`SUPT-01`, `ELEC-LEAD-02`, `DRIVER-ANON`)
- **Explicit `0.78` escalation gate:** low OCR readability (`0.05` on glare), unexpected items (`ocr < 0.85`), or tied panel scores lock at `NEEDS_HUMAN_REVIEW`
- **Atomic audit receipts:** every run emits SHA-256 `evidence_hash`, model latency/cost telemetry, and `UNIQUE idempotency_key` replay protection (`CONFIRM_ACTION`, `CONFIRM_LOCATION`, or `REJECT_FLAG`)

</td>
</tr>
</table>

<table>
<tr>
<td width="50%"><img src="assets/sitelens-desktop.png" alt="Live Workbench showing CH-4B Critical Hold, M-301 vs M-401 dual CAD floorplan overlay, crew guidance, ZoneContextCard, and cited PO/Submittal/OCR sources" width="100%"></td>
<td width="50%"><img src="assets/sitelens-po4422.png" alt="Gate B Delivery Diff Table flagging PO-4422 LUG-KIT-400A -2 short with one-click OS&D claim copy" width="100%"></td>
</tr>
<tr>
<td align="center"><sub><code>/workbench</code> — Wrong-floor hold (<code>CH-4B</code>), dual CAD overlay & zone context</sub></td>
<td align="center"><sub><code>PO-4422</code> — Gate shortage diff table & crew guidance</sub></td>
</tr>
<tr>
<td width="50%"><img src="assets/sitelens-docs.png" alt="User & Amber MCP Docs page showing local quick-start and all 7 MCP tools" width="100%"></td>
<td width="50%"><img src="assets/sitelens-pitch-slide8.png" alt="9-Slide Interactive Pitch Deck showing Project Horizon architectural proof plates" width="100%"></td>
</tr>
<tr>
<td align="center"><sub><code>/docs</code> — Local launch & 7-tool Amber MCP contract reference</sub></td>
<td align="center"><sub><code>/pitch</code> — Interactive 9-slide Track 02 deck (keyboard navigable)</sub></td>
</tr>
</table>

<details>
<summary><b>More views: Landing Hero, Docs, Mobile (390px), and Project Horizon reference plates</b></summary>
<br>

| Landing Hero (`/`) | Mobile Field View (`390×844`) |
| :---: | :---: |
| ![SiteLens Landing Hero](assets/sitelens-landing-desktop.png) | ![SiteLens 390px Mobile Workbench](assets/sitelens-mobile.png) |

| Level 4 Penthouse (`M-401 Grid C4` · `CH-4B`) | Gate B Receiving Courtyard (`PO-4422`) |
| :---: | :---: |
| ![Level 4 North Penthouse Mechanical Bay](web/public/images/chiller-bay-warm.jpg) | ![Gate B Receiving Bay](web/public/images/gate-receiving-daylight.jpg) |

| Level 2 Electrical Room (`E-201` · `LP-2A`/`2B`) | North Generator Yard Pad (`YARD-01` · `GEN-01`) |
| :---: | :---: |
| ![Level 2 Electrical Panel Room](web/public/images/electrical-panel-room-warm.jpg) | ![North Generator Yard Pad 01](web/public/images/generator-yard-warm.jpg) |

</details>

## By the numbers

Measured locally against our **Live Samples Category** (`Project Horizon`) on running `127.0.0.1:8000`, `127.0.0.1:8001/mcp`, `127.0.0.1:3000`, plus automated `pytest`, `vitest`, Playwright, and `100x verify`:

<table>
<tr>
<td align="center" width="25%"><h2>22–60 ms</h2>for SQLite zone context & material locate; <code>1.86–3.97 s</code> warm local OCR<br><sub><code>ocr_ready: true</code> at startup · <code>$0.00 / run</code></sub></td>
<td align="center" width="25%"><h2>7 / 7</h2><b>Live Samples Category</b> scenarios pass end-to-end across vision, slip, audio & rack locate<br><sub><code>python -m app.db.benchmark</code></sub></td>
<td align="center" width="25%"><h2>&lt; 0.78</h2>auto-hold confidence threshold; <code>0</code> fabricated POs on unknown/glare gear<br><sub><code>0.05</code> glare · <code>0.2469</code> unknown · <code>0.68</code> walkdown</sub></td>
<td align="center" width="25%"><h2>48 + 14 + 2</h2><code>pytest</code>, <code>vitest</code>, and Playwright E2E specs + <code>4/4</code> verified invariants hold<br><sub><code>mypy --strict</code> 25 files · <code>0</code> sloplint fails</sub></td>
</tr>
</table>

Same Track 02 benchmark run: wrong-floor `CH-4B` confidence `0.9644`, verified pad `GEN-01` `0.9624`, short-shipment `PO-4422` `0.8671`, unstaged PO fallback `LP-2A` `0.88`, live `REJECT_FLAG` (*"None of these / Flag for PM"*) `HTTP 200` (`0` console errors), and `390×844` mobile horizontal overflow `0px` across all four routes. **Honest constraint:** in offline `local` mode, raw `.wav` audio without a companion transcript or `GEMINI_API_KEY` cannot transcribe speech locally, so SiteLens explicitly pauses at `NEEDS_HUMAN_REVIEW` with clear UI instructions rather than guessing.

## How it works

Field captures enter via FastAPI (`:8000`) or Amber MCP (`:8001`), pass through local privacy scrubbing and extraction, and hit one shared SQLite ground-truth service (`SiteLensService`).

```mermaid
flowchart LR
  subgraph web["Web Workbench & Mobile UI · Next.js 15 (:3000)"]
    cap["Camera / Upload / WAV / Note / Quick-Add"]
    res["Crew Guidance + Dual CAD Overlay + Delivery Diff"]
  end
  subgraph api["FastAPI + 7-Tool Amber MCP · Python 3.11 (:8000 / :8001)"]
    direction LR
    priv["PrivacySanitizer<br/>Haar blur · EXIF strip · PII scrub"] --> ext["Extractors<br/>RapidOCR · Gemini 8s timeout"] --> link["EntityLinker<br/>SQLite PO · Spec · CAD · Zone"] --> gate{"conf ≥ 0.78<br/>& unique?"}
  end
  subgraph db["SQLite WAL Truth Store"]
    sql["projects · zones · po_lines · submittals · schedule · racks · handoffs · ledger"]
  end
  cap -->|"REST / Upload"| priv
  gate -->|"Yes"| ver["Cited Verdict + SHA-256"]
  gate -->|"No / Tie / Unknown"| ho["Human Handoff<br/>Confirm or Reject"]
  ver & ho --> res
  link <--> sql
  ho <-->|"idempotency_key lock"| sql
```

### One inspection turn, measured

```mermaid
sequenceDiagram
  actor Crew as Field Super / Amber
  participant API as SiteLens API / MCP
  participant Priv as PrivacySanitizer
  participant OCR as RapidOCR / Gemini
  participant DB as EntityLinker + SQLite
  Crew->>API: POST verify_site_equipment (ch4b_room302.png, hint="Room 302")
  API->>Priv: OpenCV Haar face blur + EXIF strip + hint scrub
  Priv-->>API: sanitized PNG (faces_blurred=0, pii_redacted=false)
  API->>OCR: extract nameplate text + bboxes (~2.3s warm CPU)
  OCR-->>API: CH-4B, Trane CGAM-120, S/N U26K04812, 480V (ocr=0.98)
  API->>DB: lookup serial/tag -> PO-4419 L3, SUB-2301 specs, M-401 + zone context
  DB-->>API: Location mismatch (L3-PLANT-302 vs L4-PENTHOUSE-N)
  API-->>Crew: WRONG_LOCATION_CRITICAL · conf 0.9644 · Hold before bolting · SHA-256
```

### Core rules & guardrails

- **Track 02 contextual awareness:** [`zone_context.py`](backend/app/engine/zone_context.py) enriches matches with what else is staged in the zone, open POs due next, schedule float (`CRITICAL` / `float_days`), and sibling CAD zones (`get_zone_context`).
- **Privacy & PII safety:** [`sanitizer.py`](backend/app/privacy/sanitizer.py) runs cached OpenCV frontal + profile Haar face cascades, re-encodes stripped PNGs, and scrubs caller hints, names, emails, and phones while preserving synthetic role tokens (`ELEC-LEAD-02`, `RIG-LEAD-01`, `SUPT-01`).
- **No-guess escalation & atomic lock:** [`confidence.py`](backend/app/engine/confidence.py) + [`store.py`](backend/app/db/store.py) lock below `0.78`, on candidate ties, or low-OCR unexpected delivery items, and enforce `BEGIN IMMEDIATE` + `UNIQUE idempotency_key` for safe retries.

<details>
<summary><b>All 7 Amber MCP tools & HTTP API endpoints</b></summary>
<br>

**7 MCP Tools (`backend/app/mcp_server.py` · `stdio` & `http://127.0.0.1:8001/mcp`):**

| MCP Tool | Arguments | Behavior |
| --- | --- | --- |
| `verify_site_equipment` | `project_id`, `image_path_or_b64`, `observed_zone_hint?`, `qr_text?` | Checks nameplate against PO, CAD sheet coords, & submittal specs |
| `reconcile_gate_delivery` | `project_id`, `slip_image_path_or_b64`, `po_number_hint?`, `driver_id?` | Computes open-balance variances (`-2` short / over / wrong item) |
| `process_site_walk_audio` | `project_id`, `audio_path_or_b64`, `speaker_role?` | Extracts `[mm:ss]` schedule slips & pauses on ties (`LP-2A`/`LP-2B`) |
| `locate_material` | `project_id`, `query_tag_or_serial` | Returns staged rack or unstaged PO delivery info + zone context |
| `get_zone_context` | `project_id`, `zone_id` | Returns staged items, expected POs, schedule, & sibling sheet zones |
| `resolve_human_handoff` | `handoff_id`, `selected_entity_id`, `decision`, `idempotency_key`, `reviewer_role?`, `notes?` | Idempotent `CONFIRM_ACTION`, `CONFIRM_LOCATION`, or `REJECT_FLAG` |
| `list_projects` | *(none)* | Lists indexed SQLite jobsites with zone, PO, and handoff counts |

**REST Endpoints (`backend/app/main.py` · `:8000`):** `GET /api/v1/health`, `GET /api/v1/projects`, `POST /api/v1/projects/import`, `GET /api/v1/project/{id}/overview`, `GET /api/v1/zone/{id}/{zone_id}/context`, `POST /api/v1/verify-equipment` (`/upload`), `POST /api/v1/reconcile-delivery` (`/upload`), `POST /api/v1/process-site-walk` (`/upload`), `GET /api/v1/locate-material`, `POST /api/v1/resolve-handoff`, `POST /api/v1/demo/{scenario_id}`, `GET /api/v1/floorplans/{file}`, `GET /api/v1/fixtures/{file}`.

</details>

<details>
<summary><b>Formal 100x verification ledger & benchmark breakdown</b></summary>
<br>

| Invariant / Suite | Result | What It Proves |
| --- | --- | --- |
| `core-zero-hallucination-invariants` | `holds` | EntityLinker uses indexed SQLite records only; `< 0.78` or ties pause; exact qty math |
| `handoff-idempotent-liveness` | `holds` | Replay returns existing receipt cleanly; `REJECT_FLAG` skips candidate membership check |
| `privacy-sanitizer-no-raw-pii` | `holds` | Scrubs names, phones, emails to role tokens across OCR & audio citations |
| `zone-context-grounding` | `holds` | `1/1` mutant caught (`100%`) — strict zone isolation for staged/PO/schedule rows |

| Benchmark Scenario | Verdict | Confidence | Warm Latency | Cost |
| --- | --- | ---: | ---: | ---: |
| `ch4b_wrong_floor` | `WRONG_LOCATION_CRITICAL` | `0.9644` | `2,430 ms` | `$0.00` |
| `gen01_verified` | `VERIFIED_MATCH` | `0.9624` | `1,861 ms` | `$0.00` |
| `po4422_short_delivery` | `SHORT_SHIPMENT_HOLD` | `0.8671` | `3,974 ms` | `$0.00` |
| `glare_ambiguous` | `AMBIGUOUS_HANDOFF` | `0.0500` | `396 ms` | `$0.00` |
| `pmp999_unmatched` | `UNMATCHED_FLAG` | `0.2469` | `2,199 ms` | `$0.00` |
| `sitewalk_audio` (`LP-2A`/`2B`) | `CONTAINS_AMBIGUITIES_REVIEW` | `0.6800` | `2 ms` | `$0.00` |
| `locate_swb_m1` | `LOCATED` | `0.9600` | `39 ms` | `$0.00` |

</details>

## Run it yourself

**No API keys required:** in default `local` mode (`$0.00/run`), everything runs offline with `RapidOCR`, OpenCV, and SQLite. Requires **Python 3.11+** and **Node.js 20+**.

```powershell
# 1. Backend environment & seed SQLite
python -m venv --system-site-packages .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item .env.example .env

# 2. Frontend dependencies
cd web; npm install; cd ..

# 3. Launch FastAPI (:8000) + Next.js (:3000) together
.\run.ps1
```

| Open | What |
| --- | --- |
| `http://127.0.0.1:3000/` | Landing page with whole-site walkthrough GIF, architecture stages & FAQ |
| `http://127.0.0.1:3000/workbench` | Live workbench (`CH-4B`, `PO-4422`, `LP-2A/2B`, `SWB-M1`, Quick-add BYOD) |
| `http://127.0.0.1:3000/docs` | Operator & 7-tool Amber MCP integration guide |
| `http://127.0.0.1:3000/pitch` | 9-slide Track 02 interactive presentation |
| `http://127.0.0.1:8000/docs` | FastAPI OpenAPI docs (`/api/v1/health` exposes `ocr_ready`) |

<details>
<summary><b>Environment variables & Hybrid Gemini VLM mode</b></summary>
<br>

See [`.env.example`](.env.example).

| Variable | Default | Purpose |
| --- | --- | --- |
| `SITELENS_MODE` | `local` | `local` (RapidOCR `$0.00`) or `hybrid` (`gemini-3.5-flash-lite` + local fallback) |
| `GEMINI_API_KEY` | *(empty)* | Required only when `SITELENS_MODE=hybrid` |
| `SITELENS_DB_PATH` | `data/sitelens.db` | Persistent SQLite database path |
| `SITELENS_CORS_ORIGINS` | `http://127.0.0.1:3000,http://localhost:3000` | Allowed frontend origins |
| `SITELENS_API_KEY` | *(unset)* | Optional Bearer auth key for `/api/v1/*` |
| `SITELENS_RATE_LIMIT_RPM` | `120` | Sliding-window RPM limit (`0` disables; returns `Retry-After` on `429`) |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:8000` | FastAPI base URL for Next.js |

</details>

<details>
<summary><b>Connect Kaya Amber via MCP (stdio or streamable-http)</b></summary>
<br>

Start HTTP transport on port `8001`:

```powershell
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m app.mcp_server --transport streamable-http --host 127.0.0.1 --port 8001
```

Or configure a `stdio` MCP client directly:

```json
{
  "mcpServers": {
    "sitelens": {
      "command": "<repo-root>/.venv/Scripts/python.exe",
      "args": ["-m", "app.mcp_server", "--transport", "stdio"],
      "cwd": "<repo-root>/backend",
      "env": { "PYTHONPATH": "<repo-root>/backend", "SITELENS_MODE": "local" }
    }
  }
}
```

</details>

<details>
<summary><b>Run tests, type checks, benchmarks, and 100x verify</b></summary>
<br>

```powershell
# Backend lint, strict types (25 files), 46 tests (85% coverage), and 7-scenario benchmark
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m ruff check backend/app backend/tests
.\.venv\Scripts\python.exe -m mypy backend/app --strict
.\.venv\Scripts\python.exe -m pytest backend/tests -v
.\.venv\Scripts\python.exe -m app.db.benchmark

# Frontend types, lint (0 warnings), 14 Vitest tests, Next build, & Playwright E2E
cd web
npx tsc --noEmit
npm run lint
npm test
npm run build
npm run test:e2e
```

</details>

<details>
<summary><b>Deploy on Docker / Render + Vercel</b></summary>
<br>

- **Backend ([`Dockerfile`](Dockerfile), [`render.yaml`](render.yaml)):** Seeds `/app/var/sitelens.db` outside `/app/data`, exposes `/api/v1/health` `HEALTHCHECK`, and configures Render/Docker CORS via `SITELENS_CORS_ORIGINS`.
- **Frontend ([`web/vercel.json`](web/vercel.json)):** Deploy `web/` on Vercel and set `NEXT_PUBLIC_API_URL` to your deployed FastAPI URL.

</details>

## Repo map

```text
backend/app/    FastAPI REST (:8000), 7-tool Amber MCP (:8001), EntityLinker, PrivacySanitizer, SQLite store
backend/tests/  48 pytest tests (zero-hallucination, Track 02 upgrades, privacy/idempotency, live MCP)
web/            Next.js 15 app (/, /workbench, /docs, /pitch), 14 Vitest specs, Playwright E2E (desktop + 390px)
data/           4 seeded construction sites (Project Horizon DC, Aurora Semi Fab, Meridian Terminal 2, Sahyadri ICU)
schemas/        Shared SiteLensResponse JSON Schema contract (v1)
verify/         100x verify invariant ledger, mutation tests & waived UI boundary log
assets/         Fresh desktop, PO-4422, Locate, Docs, Pitch, Mobile, and 2x2 workflow PNGs
```

## Built with

<p>
  <img src="https://img.shields.io/badge/Python-3.11-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.11">
  <img src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI">
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite">
  <img src="https://img.shields.io/badge/OpenCV-5C3EE8?style=flat-square&logo=opencv&logoColor=white" alt="OpenCV">
  <img src="https://img.shields.io/badge/ONNX-005CED?style=flat-square&logo=onnx&logoColor=white" alt="RapidOCR ONNX">
  <img src="https://img.shields.io/badge/Playwright-2EAD33?style=flat-square&logo=playwright&logoColor=white" alt="Playwright">
  <img src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker">
</p>

| Component | Used for |
| --- | --- |
| **FastAPI + Pydantic v2** | Strict typed REST upload & JSON endpoints, rate limiting, and `/api/v1/health` readiness |
| **Official `mcp` SDK** | 7-tool Amber integration (`stdio` + `streamable-http`) sharing the exact REST service facade |
| **RapidOCR ONNX + Gemini Flash Lite** | Offline zero-cost OCR extraction plus optional `8000 ms`-bounded multimodal VLM fallback |
| **OpenCV Haar + PrivacySanitizer** | Local face blurring, EXIF metadata stripping, and PII-to-role-token sanitization |
| **Next.js 15 + Tailwind CSS + React 19** | Hallmark Coral 4-route field interface with vector CAD pins, crew cards, and `390px` responsive views |
| **Playwright + Pytest + Vitest + 100x verify** | Continuous end-to-end verification, mutation testing, and invariant enforcement |

<br>

<p align="center">
  Built for <b>Kaya AI Grand Challenge (Edition 2 · Track 02: Contextual Intelligence)</b> · <a href="LICENSE">MIT License</a><br>
  <sub>Built by <b>Team SiteLens</b> for Track 02: Contextual Intelligence — Every site check grounded in specs, drawings, and human sign-off.</sub>
</p>
