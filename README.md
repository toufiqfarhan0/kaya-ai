# SiteLens

<p align="center">
  <a href="#four-checks-one-truth"><img src="web/public/videos/sitelens-workbench-demo.gif" alt="SiteLens: Amber's contextual eyes and ears on the job site — whole-site Chromium walkthrough across Landing, Live Workbench, Docs, and Pitch Deck" width="100%"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Kaya%20Grand%20Challenge-Track%2002%20Contextual%20Intelligence-F06A3D?style=for-the-badge&labelColor=141413" alt="Kaya AI Grand Challenge Track 02">
  <img src="https://img.shields.io/badge/Amber%20MCP-7%20Tools-141413?style=for-the-badge&labelColor=57534E" alt="7 Amber MCP Tools">
  <img src="https://img.shields.io/badge/Local%20OCR-%240.00%20%2F%20run-2E7D32?style=for-the-badge&labelColor=141413" alt="Local OCR $0.00/run">
  <a href="#judge-the-gate-in-90-seconds"><img src="https://img.shields.io/badge/100x%20verify-7%2F7%20invariants%20hold-1D4ED8?style=for-the-badge&labelColor=141413" alt="7 of 7 verified invariants holding"></a>
  <a href="#optional-docker-render-and-vercel"><img src="https://img.shields.io/badge/docker%20compose-up-2496ED?style=for-the-badge&logo=docker&logoColor=white&labelColor=141413" alt="docker compose up"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-FAF9F5?style=for-the-badge&labelColor=141413" alt="MIT license"></a>
</p>

<p align="center">
  <b><a href="https://youtu.be/CZ7LYePJaRo">▶ Watch Demo Video</a></b>
  &nbsp;·&nbsp; <a href="#four-checks-one-truth">Four live checks</a>
  &nbsp;·&nbsp; <a href="#what-it-does">What it does</a>
  &nbsp;·&nbsp; <a href="#by-the-numbers">By the numbers</a>
  &nbsp;·&nbsp; <a href="#judge-the-gate-in-90-seconds">Judge in 90s</a>
  &nbsp;·&nbsp; <a href="#how-it-works">How it works</a>
  &nbsp;·&nbsp; <a href="#quick-start">Run it</a>
  &nbsp;·&nbsp; <a href="#repository-layout">Repo map</a>
  &nbsp;·&nbsp; <a href="./PITCH_DECK.md">Pitch deck</a>
</p>

<br>

> **"The crane just lowered Chiller CH-4B onto Room 302. Wait — Drawing M-401 puts it upstairs on Level 4 Penthouse."**<br>
> On hyperscale data center and critical-facility builds, procurement teams spend weeks chasing factory lead times — only for a 30-second oversight under a waiting crane, a hastily signed Gate B delivery slip, or a forgotten walkdown decision to stall commissioning and trigger **\$50,000+ in rework and lost critical-path days**.

In the office, **Kaya AI's Amber** already tracks every purchase order, vendor commitment, submittal, drawing sheet, and delivery schedule. What Amber cannot see is what is physically happening on the concrete pad. Meanwhile, superintendents, gate clerks, and warehouse leads see what is right in front of them — a nameplate under dim mechanical-room lighting, a stacked pallet by Gate B, or a spoken corridor change — but rarely have time to stop, open six PDFs and BIM folders, and cross-check systems before making the call.

**SiteLens** closes that last-mile blind spot as Amber's **Contextual Intelligence** layer (built for the **Kaya AI Grand Challenge — Track 02: Contextual Intelligence**): point a phone camera at an equipment nameplate or packing slip, drop a `.pdf` submittal or gate manifest, or speak a site-walk note — and get a cited **match, wrong-floor hold, gate shortage diff, or human confirmation gate** in seconds, with zero fabricated POs and zero worker tracking.

**Demo Video:** [Watch on YouTube (`https://youtu.be/CZ7LYePJaRo`)](https://youtu.be/CZ7LYePJaRo) · Local Workbench: [`/workbench`](http://127.0.0.1:3000/workbench) · Docs & MCP: [`/docs`](http://127.0.0.1:3000/docs) · Pitch: [`/pitch`](http://127.0.0.1:3000/pitch) · API Health: [`/api/v1/health`](http://127.0.0.1:8000/api/v1/health). Clone this repo and follow [Quick start](#quick-start) to run the full stack offline in `$0.00` local mode.

## Table of contents

- [What it is](#what-it-is)
- [Who it is for](#who-it-is-for)
- [Track 02](#track-02)
- [Four checks, one truth](#four-checks-one-truth)
- [How anyone can use it](#how-anyone-can-use-it)
- [What it does](#what-it-does)
- [Important links](#important-links)
- [Built with](#built-with)
- [Prerequisites](#prerequisites)
- [Quick start](#quick-start)
- [Verification and zero-hallucination gate](#verification-and-zero-hallucination-gate)
  - [By the numbers](#by-the-numbers)
  - [Judge the gate in 90 seconds](#judge-the-gate-in-90-seconds)
  - [The failures verification catches](#the-failures-verification-catches)
  - [How this meets the brief](#how-this-meets-the-brief)
  - [Honesty: limitations](#honesty-limitations)
- [How it works](#how-it-works)
  - [One inspection turn, measured](#one-inspection-turn-measured)
  - [Context engine: how SiteLens grounds a capture](#context-engine-how-sitelens-grounds-a-capture)
  - [What the field operator does](#what-the-field-operator-does)
  - [Verification lifecycle](#verification-lifecycle)
  - [Why one shared SQLite truth engine](#why-one-shared-sqlite-truth-engine)
  - [Privacy scrubbing and atomic human locks](#privacy-scrubbing-and-atomic-human-locks)
  - [What happens when SiteLens cannot match](#what-happens-when-sitelens-cannot-match)
  - [Core rules & guardrails](#core-rules--guardrails)
- [Engine and MCP internals](#engine-and-mcp-internals)
  - [Source & invariant map](#source--invariant-map)
- [Workbench UI](#workbench-ui)
- [HTTP API](#http-api)
- [Seeded projects, storage, and data](#seeded-projects-storage-and-data)
- [Configuration](#configuration)
- [Example runs and benchmarks](#example-runs-and-benchmarks)
- [Optional Docker, Render, and Vercel](#optional-docker-render-and-vercel)
- [Repository layout](#repository-layout)

## What it is

On mission-critical builds — hyperscale data centers, semiconductor cleanroom fabs, airport concourses, and hospital ICU wings — schedules slip in two ways: factory delays upstream, and **hundreds of tiny unverified physical decisions every day on site**. SiteLens gives both field crews and **Kaya Amber** grounded physical awareness before concrete is poured, bolts are torqued, or a driver pulls out of Gate B.

Every check ties real physical evidence (phone photos, `.pdf` slips/submittals, spoken walkdown memos, rack tags) directly to the active project's contractual truth without fabricating answers, returning a strict `SiteLensResponse`:

- a clear verdict (`VERIFIED_MATCH`, `WRONG_LOCATION_CRITICAL`, `SHORT_SHIPMENT_HOLD`, `CONTAINS_AMBIGUITIES_REVIEW`, `LOCATED`, `AMBIGUOUS_HANDOFF`, or `UNMATCHED_FLAG`)
- cited PO lines, CAD sheets & grid coordinates, submittal specs (`key_specs`), and exact OCR / `[mm:ss]` audio segments
- live **Zone Context** (*what else is staged here, what POs arrive next, and critical schedule float*)
- concrete **Who / When / Action** steps + downloadable NCR hold markdown or copy-ready OS&D shortage claims
- a `PrivacyAudit` receipt (local YuNet/Haar face blur, EXIF stripping, spaCy NER PII redaction) and deterministic `sha256:` `evidence_hash`

SiteLens is not an ungrounded VLM wrapper. An offline vision, PDF, and speech stack (`OpenCV` + `RapidOCR` + `IBM docling-parse` + `faster-whisper`, with optional `gemini-3.5-flash-lite` hybrid fallback) extracts site signals locally, while a closed-world SQLite engine (`EntityLinker`) **refuses to guess** whenever confidence drops below `0.78` or panel candidates tie — exposing the exact same truth layer over REST (`:8000`) and a **7-tool MCP server** (`:8001/mcp` or `stdio`).

## Who it is for

- **Field Superintendents & MEP Foremen** — verify a 4-ton chiller, switchboard, or UPS from a phone camera while the rigging crew waits, catching wrong-floor placements and 480V/415V voltage mismatches before anchors go in.
- **Receiving Clerks & Gate Inspectors** — snap a truck packing slip (or drop a vendor `.pdf`) at Gate B to flag missing lugs, incomplete shipments, or wrong deliveries *before* signing the Bill of Lading.
- **Warehouse & Laydown Leads** — search any equipment tag, PO number, serial, or yard bay to pull exact rack coordinates, cross-floor 3D install routes, and adjacent staged gear.
- **Project Managers & Commissioning Teams** — turn messy spoken walkdown notes into timestamped schedule impact alerts (`+2d` critical-path slips) and clean Confirm/Reject decisions when two tags (`LP-2A` vs `LP-2B`) sound ambiguous.
- **Kaya Amber (Procurement & Supply-Chain Agent)** — call SiteLens headlessly over MCP (`verify_site_equipment`, `reconcile_gate_delivery`, `process_site_walk_audio`, `locate_material`, `get_zone_context`, `resolve_human_handoff`, `list_projects`) so Amber reacts immediately to physical site holds, gate shortages, and schedule changes.

## Track 02

**Track 02 (Contextual Intelligence)** asks what Amber would know if it could see the site the way the crew on it does — and guarantees Amber stops and asks a human rather than fabricating certainty when something fails to match.

How SiteLens solves all four daily site questions:

- **Is this the right thing, in the right place?** Nameplate OCR & QR decoding (`CH-4B`, `U26K04812`) cross-check `po_lines`, `submittals`, and `drawing_zones` (`M-301` Observed vs `M-401` Specified) plus `IFC4` 3D BIM before bolting or energizing.
- **What was decided?** Walkdown audio and field notes extract `[mm:ss]` schedule deltas, field holds, and reroute decisions — and pause cleanly whenever an entity reference (`LP-2A` vs `LP-2B`) is tied or unclear.
- **Where is it, and what is around it?** `locate_material` and `get_zone_context` resolve laydown bays, pending-delivery PO targets, crane-path schedule float (`float_days`), and co-located equipment on the same drawing sheet.
- **What should happen next?** Every result gives **Who / When / Action** instructions, downloadable NCR `.md` hold reports, and one-click OS&D claims synced to Amber's queue.
- **Privacy-by-design & zero hallucination:** Local `YuNet` ONNX + Haar face blurring, EXIF stripping, and `spaCy` NER role-token scrubbing (`SUPT-01`, `RIG-LEAD-01`, `DRIVER-ANON`) eliminate real-person tracking; unknown items (`PMP-999`) and glare frames (`0.05` confidence) halt cleanly instead of guessing.

## Four checks, one truth

<a href="#how-anyone-can-use-it"><img src="assets/sitelens-workflows.png" alt="Four live SiteLens workbench workflows: CH-4B spatial hold, PO-4422 gate delivery shortage, LP-2A/LP-2B site-walk disambiguation, and SWB-M1 warehouse rack locate with zone context." width="100%"></a>

<sub>Real Chromium captures from <a href="http://127.0.0.1:3000/workbench"><code>/workbench</code></a> running the seeded <b>Live Samples Category</b> on Project Horizon (<code>PROJ-HORIZON-DC1</code>) — zero confidential data, all results backed live by FastAPI + SQLite.</sub>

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
<summary><b>More views: Landing Hero, Mobile (390×844), and Project Horizon architectural reference plates</b></summary>
<br>

| Landing Hero (`/`) | Mobile Field View (`390×844`) |
| :---: | :---: |
| ![SiteLens Landing Hero](assets/sitelens-landing-desktop.png) | ![SiteLens 390px Mobile Workbench](assets/sitelens-mobile.png) |

| Locate & Spatial Overlay (`SWB-M1`) | North Generator Yard Pad (`YARD-01` · `GEN-01`) |
| :---: | :---: |
| ![Locate material with rack pin and zone context](assets/sitelens-locate.png) | ![North Generator Yard Pad 01](web/public/images/generator-yard-warm.jpg) |

| Level 4 Penthouse (`M-401 Grid C4` · `CH-4B`) | Gate B Receiving Courtyard (`PO-4422`) |
| :---: | :---: |
| ![Level 4 North Penthouse Mechanical Bay](web/public/images/chiller-bay-warm.jpg) | ![Gate B Receiving Bay](web/public/images/gate-receiving-daylight.jpg) |

| Level 2 Electrical Room (`E-201` · `LP-2A`/`2B`) | Architecture Summary (4 Workflows) |
| :---: | :---: |
| ![Level 2 Electrical Panel Room](web/public/images/electrical-panel-room-warm.jpg) | ![SiteLens workflows banner](assets/sitelens-workflows.png) |

</details>

## How anyone can use it

SiteLens supports **two ways to evaluate** with any `PNG`, `JPEG`, `WEBP`, or `MPO` upload (up to `10 MB`), vector/scanned `.pdf` gate slips & engineering submittals (up to `25 MB`), or `.wav`/`.mp3`/`.m4a` voice recordings (up to `25 MB`):

1. **Test immediately with Live Samples (`Project Horizon` & 3 sibling jobsites):** Open [`/workbench`](http://127.0.0.1:3000/workbench), switch between all 4 indexed projects (`PROJ-HORIZON-DC1`, `PROJ-MERIDIAN-T2`, `PROJ-AURORA-FAB`, `PROJ-SAHYADRI-MED`), and click any one-tap preset (**Chiller CH-4B in Room 302**, **Gate B slip PO-4422**, **Level 2 site-walk memo**, **Generator GEN-01**, **Blurry nameplate**, **Unknown pump PMP-999**) — or run **Locate (`SWB-M1` / `LP-2A`)**.
2. **Test real photos from a phone camera or Google Images:** Search Google Images for e.g. `"Trane chiller nameplate"`, `"Caterpillar generator nameplate"`, `"HVAC data plate"`, or `"construction packing slip example"`, then pick either path:
   - **Upload onto Project Horizon (see zero-hallucination refusal):** If the photo's serial or tag is absent from Project Horizon's SQLite POs, SiteLens refuses to fabricate a match and flags `Unknown Equipment — Flag for PM` (`UNMATCHED_FLAG`).
   - **Test end-to-end with your own site (`+ Import project → Quick-add jobsite form`):** Enter the equipment tag, model/serial, and target room from your Google/camera photo into the 15-second guided form (no JSON required) — or parse an engineering submittal `.pdf` offline (`docling-parse`), inspect `3D BIM (.ifc)`, switch to your new project, and upload the photo — SiteLens returns `VERIFIED_MATCH` when the room matches, or fires **`WRONG_LOCATION_CRITICAL`** if you pass a wrong room hint!

## What it does

<table>
<tr>
<th width="50%" align="left">In the field, on any phone or desktop</th>
<th width="50%" align="left">For Kaya Amber, over MCP & REST</th>
</tr>
<tr valign="top">
<td>

- **Verify gear before bolting:** upload or snap a chiller/generator/panelboard nameplate or QR code; inspect rotatable **3D Isometric**, interactive **`IFC4` 3D BIM**, or dual **2D CAD** sheets (`M-301` Observed vs `M-401` Specified), submittal `key_specs`, and clear **Who / When / Action** crew instructions
- **Catch short deliveries at the gate:** reconcile photo or **`.pdf` packing slips** (`PO-4422`, parsed offline via `IBM docling-parse` + `pypdfium2`) against remaining open quantities with per-line receipt bars and one-click OS&D claim export
- **Turn site-walk memos into schedule updates:** drop `.wav`/`.mp3`/`.m4a` audio, pick a quick-note preset, or use voice dictation — offline `faster-whisper-tiny.en` + acoustic diarizer (`SUPT-01`, `ELEC-LEAD-02`) extract `[mm:ss]` schedule deltas and pause on ambiguous panels (`LP-2A` vs `LP-2B`)
- **Find staging racks & zone context:** query any tag, PO, or unstaged item (`SWB-M1`, `LP-2A`) to see cross-floor 3D routes, rack coordinates, install room pins, and **"What else is here & planned next"**
- **Zero-JSON project & BIM onboarding:** import a custom construction site using the guided **Quick-add jobsite form**, offline **submittal `.pdf` parser**, live **`IFC4` BIM viewer**, starter template, or `.json` file

</td>
<td>

- **7 identical MCP tools + REST endpoints:** `verify_site_equipment`, `reconcile_gate_delivery`, `process_site_walk_audio`, `locate_material`, `resolve_human_handoff`, `get_zone_context`, and `list_projects` (`stdio` & `streamable-http` on `:8001/mcp`)
- **Resilient offline extraction:** OpenCV `QRCodeDetector`, CLAHE contrast enhancement, `90°/270°` rotation fallback, OCR-confusable normalization (`0/O`, `1/I/l`, `5/S`, `8/B`), plus `IBM docling-parse` PDF tables
- **Closed-world SQLite linking + live BIM:** searches strictly inside the active project’s indexed PO lines, submittals, schedules, and drawings — unknown items (`PMP-999`) return `UNMATCHED_FLAG` instead of inventing a PO — and serves live `IfcOpenShell` `IFC4` models (`/bim.ifc`)
- **Local privacy firewall:** OpenCV **YuNet** ONNX + Haar frontal/profile face blur, lossless EXIF byte stripping, and **spaCy NER** (`en_core_web_sm`) + regex scrubbing to role tokens (`SUPT-01`, `ELEC-LEAD-02`, `DRIVER-ANON`)
- **Explicit `0.78` escalation & atomic receipts:** low OCR readability (`0.05` on glare), unexpected items (`ocr < 0.85`), or tied panel scores lock at `NEEDS_HUMAN_REVIEW`, while every decision emits SHA-256 `evidence_hash` and `UNIQUE idempotency_key` protection (`CONFIRM_ACTION`, `CONFIRM_LOCATION`, `APPROVE_MATCH`, or `REJECT_FLAG`)

</td>
</tr>
</table>

## Important links

| | |
| --- | --- |
| **Demo Video (YouTube)** | https://youtu.be/CZ7LYePJaRo |
| **Live Workbench** | http://127.0.0.1:3000/workbench |
| **Landing & FAQ** | http://127.0.0.1:3000/ |
| **User & MCP Docs** | http://127.0.0.1:3000/docs |
| **Interactive Pitch Deck** | http://127.0.0.1:3000/pitch (or [`PITCH_DECK.md`](PITCH_DECK.md)) |
| **API OpenAPI / Health** | http://127.0.0.1:8000/docs · http://127.0.0.1:8000/api/v1/health |
| **MCP HTTP Endpoint** | http://127.0.0.1:8001/mcp |
| **Live Demo Runbook** | [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md) |
| **Seed Data Provenance** | [`data/project_horizon/SOURCES.md`](data/project_horizon/SOURCES.md) |
| **Shared JSON Contract** | [`schemas/sitelens_response.schema.json`](schemas/sitelens_response.schema.json) |
| **100x Verification Ledger** | [`verify/ledger.tsv`](verify/ledger.tsv) · [`verify/mutation/`](verify/mutation/) |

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

| Component | Purpose in SiteLens |
| --- | --- |
| **FastAPI + Pydantic v2** | Strict typed REST upload & JSON API on port **8000**, bearer API-key auth hook, sliding-window rate limiter, and `/api/v1/health` readiness. |
| **Official `mcp` SDK** | 7-tool Amber MCP server (`stdio` + `streamable-http` on **8001**) calling the exact same `SiteLensService` facade as REST. |
| **OpenCV YuNet + Haar + spaCy NER** | Local ONNX `YuNet` (`face_detection_yunet_2023mar.onnx`) + Haar face blurring, EXIF byte stripping, and offline `spaCy` (`en_core_web_sm`) PERSON PII scrubbing into role tokens. |
| **Faster-Whisper + Diarizer** | Offline CPU (`int8`) `faster-whisper-tiny.en` with word-level timestamps and pure-`numpy` spectral speaker clustering (`SUPT-01`, `ELEC-LEAD-02`, `MECH-LEAD-01`) at `$0.00 / run`. |
| **IBM docling-parse + RapidOCR** | Offline vector PDF submittal & gate slip table extraction (`docling-parse` + `pypdfium2` + `RapidOCR` fallback), OpenCV `QRCodeDetector`, CLAHE enhancement, `90°/270°` rotation, and confusable normalization. |
| **3D Isometric Twin + IFC4 BIM** | Interactive rotatable Atlas-style 2:1 isometric 3D building map (`d3-zoom`) + real `IfcOpenShell` IFC4 generator (`GET /bim.ifc`) and `web-ifc` WASM + Three.js 3D BIM viewer. |
| **Google Gemini (Optional)** | Hybrid multimodal VLM / audio transcription fallback (`gemini-3.5-flash-lite`) with hard latency timeout and deterministic local fallback. |
| **SQLite WAL** | Persistent closed-world ground-truth store (`projects`, `drawing_zones`, `po_lines`, `submittals`, `schedule_activities`, `warehouse_inventory`, `human_handoffs`, `audit_ledger`). |
| **Next.js 15 + React 19 + Tailwind** | Responsive mobile-first (`390px` + desktop) field workbench, 3D/2D spatial switcher, interactive dual-sheet SVG pin zoom modal, `/docs`, and 9-slide `/pitch` deck. |
| **Pytest + Vitest + Playwright + 100x verify** | Unit, security, contract, real Chromium E2E checks, plus mutation testing over core invariants. |

## Prerequisites

- **Python 3.11+**
- **Node.js 20+**
- **Offline mode works out of the box** (`SITELENS_MODE=local`, zero API keys required)
- Optional: `GEMINI_API_KEY` if you want `SITELENS_MODE=hybrid` for raw un-transcribed voice `.wav` uploads or degraded VLM fallback

Copy [`.env.example`](.env.example) to `.env`. Never commit `.env`.

## Quick start

```powershell
# 1. Backend environment & seed SQLite (creates all 4 sample construction projects)
python -m venv --system-site-packages .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item .env.example .env

# 2. Frontend dependencies
cd web; npm install; cd ..

# 3. Launch FastAPI (:8000) + Next.js (:3000) together
# Windows PowerShell:
.\run.ps1
# macOS / Linux:
./run.sh
# Or start API (:8000), MCP HTTP (:8001), and Web (:3000) cleanly with Docker Compose:
docker compose up --build
```

Or launch each process in its own terminal (including the MCP HTTP server):

```powershell
# Terminal 1 — FastAPI REST (:8000)
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Amber MCP HTTP (:8001)
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m app.mcp_server --transport streamable-http --host 127.0.0.1 --port 8001

# Terminal 3 — Next.js Workbench (:3000)
cd web
npm run dev
```

| Open | What |
| --- | --- |
| `http://127.0.0.1:3000/` | Landing page with whole-site walkthrough GIF, architecture stages & FAQ |
| `http://127.0.0.1:3000/workbench` | Live field workbench (`CH-4B`, `PO-4422`, `LP-2A/2B`, `SWB-M1`, Quick-add BYOD) |
| `http://127.0.0.1:3000/docs` | Operator & 7-tool Amber MCP integration guide |
| `http://127.0.0.1:3000/pitch` | 9-slide Track 02 interactive presentation |
| `http://127.0.0.1:8000/docs` | FastAPI OpenAPI docs (`/api/v1/health` reports `ocr_ready`, `projects_indexed`, `open_handoffs`) |

## Verification and zero-hallucination gate

SiteLens treats trustworthiness as a testable invariant, not a marketing claim. Seven domain invariants in [`verify/ledger.tsv`](verify/ledger.tsv) cover core matching math, human handoff idempotency, PII sanitization, strict zone isolation, IFC4 BIM generation, PDF extraction, and 2:1 isometric coordinate projection — backed by pytest suites, mutation tests in [`verify/mutation/`](verify/mutation/), frontend Vitest specs, and real Chromium Playwright E2E checks.

### By the numbers

<table>
<tr>
<td align="center" width="25%"><h2>22–60 ms</h2>for SQLite zone context & material locate; <code>~1.8–3.9 s</code> warm OCR; <code>~0.7–1.9 s</code> offline Whisper<br><sub><code>ocr_ready: true</code> at startup · <code>$0.00 / run</code></sub></td>
<td align="center" width="25%"><h2>7 + 5</h2><b>Live Samples (7/7)</b> + <b>Unseen Messy Stress Tests (5/5)</b> pass (<code>0%</code> false positives)<br><sub><code>python -m app.db.benchmark --stress</code></sub></td>
<td align="center" width="25%"><h2>&lt; 0.78</h2>auto-hold confidence threshold; <code>0</code> fabricated POs on unknown/glare gear<br><sub><code>0.05</code> glare · <code>0.2469</code> unknown · <code>0.68</code> walkdown</sub></td>
<td align="center" width="25%"><h2>62 + 17 + 2</h2><code>pytest</code>, <code>vitest</code>, and Playwright E2E specs + <code>7/7</code> verified invariants hold<br><sub><code>mypy --strict</code> · <code>0</code> eslint warnings</sub></td>
</tr>
</table>

### Judge the gate in 90 seconds

Four numbers, all reproducible directly from this repository without any API key:

| | |
| --- | --- |
| **`7 / 7`** | domain invariants verified in [`verify/ledger.tsv`](verify/ledger.tsv) and killed under planted mutations in [`verify/mutation/`](verify/mutation/) |
| **`7 + 5`** | live Horizon checks (`7/7`) + unseen rotated/glare/confusable stress tests (`5/5`, `0.0%` false positives) via `python -m app.db.benchmark --stress` |
| **`< 0.78`** | hard confidence & tie escalation threshold — glare (`0.0500`), unknown tags (`0.2469`), and tied panels (`0.6800`) pause cleanly for human sign-off |
| **`62 + 17 + E2E`** | backend `pytest` specs + frontend `vitest` specs + Playwright headless Chrome desktop (`1440×900`), mobile (`390×844`), and custom BYOD upload sweeps |

Seven invariants verified in [`verify/ledger.tsv`](verify/ledger.tsv):

| Invariant / Liveness | Covers | Proof File |
| --- | --- | --- |
| `core-zero-hallucination-invariants` | `delivery_reconciler.py`, `entity_linker.py`, `confidence.py`, `spatial_checker.py` | [`verify/mutation/core-zero-hallucination-invariants.txt`](verify/mutation/core-zero-hallucination-invariants.txt) |
| `handoff-idempotent-liveness` | `warehouse_locator.py`, `store.py` | [`verify/mutation/handoff-idempotent-liveness.txt`](verify/mutation/handoff-idempotent-liveness.txt) |
| `privacy-sanitizer-no-raw-pii` | `sanitizer.py`, `sitewalk_mapper.py` | [`verify/mutation/privacy-sanitizer-no-raw-pii.txt`](verify/mutation/privacy-sanitizer-no-raw-pii.txt) |
| `zone-context-grounding` | `zone_context.py` | [`verify/mutation/zone-context-grounding.txt`](verify/mutation/zone-context-grounding.txt) |
| `bim-ifc-schema-grounding` | `bim_ifc.py` | [`verify/mutation/bim-ifc-schema-grounding.txt`](verify/mutation/bim-ifc-schema-grounding.txt) |
| `pdf-submittal-slip-grounding` | `pdf_extractor.py` | [`verify/mutation/pdf-submittal-slip-grounding.txt`](verify/mutation/pdf-submittal-slip-grounding.txt) |
| `iso-3d-projection-invariants` | `projection.ts`, `siteScene.ts` | [`verify/mutation/iso-3d-projection-invariants.txt`](verify/mutation/iso-3d-projection-invariants.txt) |

Run the entire backend + frontend verification suite yourself:

```powershell
# Backend lint, strict types, 62 tests, and 7 + 5 stress benchmark
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m ruff check backend/app backend/tests examples
.\.venv\Scripts\python.exe -m mypy backend/app --strict
.\.venv\Scripts\python.exe -m pytest backend/tests -v
.\.venv\Scripts\python.exe -m app.db.benchmark --stress
.\.venv\Scripts\python.exe examples/amber_mcp_demo.py

# Frontend types, lint (0 warnings), 17 Vitest specs, Next build, & Playwright E2E
cd web
npx tsc --noEmit
npm run lint
npm test
npm run build
npm run test:e2e
```

### The failures verification catches

Real mutation test transcripts saved in [`verify/red/core-zero-hallucination-invariants.txt`](verify/red/core-zero-hallucination-invariants.txt) and [`verify/mutation/zone-context-grounding.txt`](verify/mutation/zone-context-grounding.txt) prove the suite fails loudly if quantity math or zone filtering drifts:

```text
# defect: backend/app/engine/delivery_reconciler.py:69 edit: Corrupt delivery variance math
FAILED backend/tests/test_delivery_and_sitewalk.py::test_reconcile_line_quantities_invariant[6-0-4-6--2-SHORT]
  rem, var, status = reconcile_line_quantities(ordered, prev, delivered)
  assert var == exp_var
  AssertionError: assert 10 == -2
```

```text
mutate zone-context-grounding
files backend/app/engine/zone_context.py
killed    1. The check failed on a planted defect.
survived  0. score 1 of 1 caught (100%).
  killed  backend/app/engine/zone_context.py:33  edit: Invert storage zone filter to return items from wrong zones. exit 1
```

### How this meets the brief

Kaya AI Track 02 rewards systems Amber and a human superintendent can trust tomorrow morning:

- **Accuracy & grounding:** Unknown items (`PMP-999` → `0.2469` confidence) and glare frames (`0.0500`) never guess a PO line; every verdict cites exact `po_lines`, `submittals`, `drawing_zones` sheets (`M-301`, `M-401`, `E-201`), or `[mm:ss]` audio segments.
- **Customer value:** Catches wrong-floor mechanical installations (`CH-4B`), gate delivery shortages (`PO-4422` `-2` lugs), and laydown rack locations (`SWB-M1`) before rework or lost crane time.
- **Trustworthiness:** `0.78` confidence escalation gate, atomic `BEGIN IMMEDIATE` + `UNIQUE idempotency_key` human resolution receipts, and local PII scrubbing before persistence.
- **Build quality:** Unified FastAPI + 7-tool MCP architecture with `mypy --strict`, zero-warning ESLint, Playwright desktop (`1440×900`) & mobile (`390×844`, `0px` horizontal overflow) E2E coverage, and single-command startup.

### Honesty: limitations

- **Offline audio & speaker diarization (`local` mode):** Raw `.wav`, `.mp3`, and `.m4a` site-walk recordings transcribe locally via CPU **`faster-whisper` (`tiny.en` `int8`)** with `word_timestamps=True` plus PyAV/`numpy` spectral speaker clustering (`offline-acoustic-diarizer-v1`) (`$0.00/run`). `whisperx` / `pyannote.audio`, `surya-ocr`, `paddleocr`, and `gliner` were intentionally avoided because their pinned `huggingface-hub` (`<1.0` / `<2.0`) and multi-GB `torch` requirements conflict with `faster-whisper 1.2.1`; instead, SiteLens pairs `docling-parse` + `pypdfium2` + `RapidOCR` + `OpenCV YuNet` (`face_detection_yunet_2023mar.onnx`) + `spaCy` (`en_core_web_sm`) in a unified conflict-free CPU stack. In minimal 512 MB cloud containers (`SITELENS_DISABLE_WHISPER=1`) where no sidecar `.segments.json` or `GEMINI_API_KEY` is provided, SiteLens safely pauses at `NEEDS_HUMAN_REVIEW` instead of fabricating text.
- **3D Twin & BIM fallbacks:** Every indexed project dynamically generates a real `IFC4` geometry twin via `IfcOpenShell` (`/api/v1/project/{id}/bim.ifc`) and renders via `web-ifc` WASM + Three.js (`OrbitControls`), alongside a zero-WebGL rotatable 2:1 isometric SVG twin (`SiteIsoMap`) and parametric schematic CAD plates (`E-201.svg`, `M-301.svg`, `M-401.svg`, `YARD-01.svg`) for headless or software-rendered browsers.
- **Single-node SQLite persistence by default:** Ideal for local demos and single-container deployment; multi-region hosted fleets would swap SQLite WAL (`backend/app/db/store.py`) for Postgres.

## How it works

Field captures enter via FastAPI (`:8000`) or Amber MCP (`:8001`), pass through local privacy scrubbing and extraction, and hit one shared SQLite ground-truth service (`SiteLensService`).

```mermaid
flowchart LR
  subgraph web["Web Workbench & Mobile UI · Next.js 15 (:3000)"]
    cap["Camera / Photo / PDF / Audio / Quick-Add"]
    res["Crew Guidance + 3D Iso / IFC4 BIM + Dual CAD + Diff"]
  end
  subgraph api["FastAPI + 7-Tool Amber MCP · Python 3.11 (:8000 / :8001)"]
    direction LR
    priv["PrivacySanitizer<br/>YuNet+Haar · EXIF · spaCy NER"] --> ext["Extractors<br/>RapidOCR/QR · docling-parse PDF · Whisper+Diarizer"] --> link["EntityLinker<br/>SQLite PO · Spec · CAD/IFC4 · Zone"] --> gate{"conf ≥ 0.78<br/>& unique?"}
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
  API->>Priv: OpenCV YuNet+Haar blur + EXIF strip + spaCy NER scrub
  Priv-->>API: sanitized PNG (faces_blurred=0, pii_redacted=false)
  API->>OCR: CLAHE / QR / 0-90-270 RapidOCR (~2.8s warm CPU)
  OCR-->>API: CH-4B, Trane CGAM-120, S/N U26K04812, 480V (ocr=0.98)
  API->>DB: lookup serial/tag -> PO-4419 L3, SUB-2301 specs, M-401 + IFC4 BIM + zone context
  DB-->>API: Location mismatch (L3-PLANT-302 vs L4-PENTHOUSE-N)
  API-->>Crew: WRONG_LOCATION_CRITICAL · conf 0.9644 · Hold before bolting · SHA-256
```

### Core rules & guardrails

- **Track 02 contextual awareness:** [`zone_context.py`](backend/app/engine/zone_context.py) enriches matches with what else is staged in the zone, open POs due next, schedule float (`CRITICAL` / `float_days`), and sibling CAD zones (`get_zone_context`).
- **Privacy & PII safety:** [`sanitizer.py`](backend/app/privacy/sanitizer.py) runs local ONNX **YuNet** + Haar frontal/profile face cascades, re-encodes stripped PNGs, and pairs `spaCy` NER (`en_core_web_sm`) with regex rules to scrub names, emails, and phones while preserving synthetic role tokens (`ELEC-LEAD-02`, `RIG-LEAD-01`, `SUPT-01`).
- **No-guess escalation & atomic lock:** [`confidence.py`](backend/app/engine/confidence.py) + [`store.py`](backend/app/db/store.py) lock below `0.78`, on candidate ties, or low-OCR unexpected delivery items, and enforce `BEGIN IMMEDIATE` + `UNIQUE idempotency_key` for safe retries.

### Context engine: how SiteLens grounds a capture

Our own local engine — never a free-form hallucinated prompt: every capture passes through a local privacy firewall, deterministic/offline signal extraction, and four SQLite truth lanes fused strictly inside the active `project_id`:

```mermaid
flowchart LR
  cap["field capture<br/>photo · pdf · wav · query"] --> p["Privacy Firewall<br/>YuNet+Haar · EXIF · spaCy NER"]
  p --> v["Vision & PDF<br/>QR · RapidOCR · CLAHE · docling-parse"]
  p --> a["Speech & Diarizer<br/>faster-whisper · spectral speakers"]
  v & a --> e1["purchase orders<br/>model · serial · open qty"]
  v & a --> e2["drawings & BIM<br/>CAD pins · IFC4 storeys"]
  v & a --> e3["submittals & schedule<br/>voltage/spec · float_days"]
  v & a --> e4["warehouse & zone context<br/>staged racks · nearby gear"]
  e1 & e2 & e3 & e4 --> g{"confidence ≥ 0.78<br/>& unique match?"}
  g -->|"Yes"| ok["Cited Verdict + 3D/CAD + SHA-256"]
  g -->|"No / Tie / Unknown"| ho["Human Handoff Lock (Confirm / Reject)"]
```

### What the field operator does

On [`/workbench`](http://127.0.0.1:3000/workbench), operators choose a jobsite from the top project switcher (or click **+ Import project** to add their own) and pick one of four workflows:

1. **Equipment:** Snap or upload a nameplate image, optionally type a room hint (`Room 302`), or click a seeded preset (`CH-4B`, `GEN-01`, `Blurry glare`, `Unknown PMP-999`).
2. **Gate slip:** Upload a paper packing slip photo or click **Gate B slip PO-4422** to reconcile received line counts against open PO quantities (`ordered - prev_received`).
3. **Site walk:** Upload `.wav` audio, paste field walk notes, or use voice dictation to extract `[mm:ss]` schedule deltas and flag tied panels (`LP-2A` vs `LP-2B`).
4. **Locate:** Search any equipment tag, serial, PO number, or panel (`SWB-M1`, `LP-2A`) to pinpoint staging rack coordinates, install destination, and live zone context.

### Verification lifecycle

Every request routes through [`SiteLensService`](backend/app/service.py):

1. **Validate & decode payload:** Enforce `10 MB` image / `25 MB` audio caps and restrict filesystem path reads strictly to project fixtures (`resolve_safe_fixture_path` in [`backend/app/config.py`](backend/app/config.py#L125-L151)).
2. **Privacy scrub (`PrivacySanitizer`):** Run OpenCV Haar frontal + profile face blur (`blur_faces`), strip EXIF/metadata by re-encoding image bytes, and scrub personal names, phone numbers, and emails from hints/notes into synthetic role tokens (`SUPT-01`, `ELEC-LEAD-02`, `DRIVER-ANON`).
3. **Signal extraction (`vision_extractor.py` / `audio_extractor.py`):** Warm `RapidOCR ONNX` reads nameplate or packing slip text and confidence locally (`$0.00`); `SITELENS_MODE=hybrid` optionally calls `gemini-3.5-flash-lite` with deterministic fallback.
4. **Closed-world SQLite entity linking & domain checks:** Queries are scoped cleanly by `project_id` across `spatial_checker.py`, `delivery_reconciler.py`, `sitewalk_mapper.py`, `warehouse_locator.py`, and `zone_context.py`.
5. **Confidence gate & atomic persistence (`confidence.py` / `store.py`):** Below `0.78`, on candidate ties, or low-OCR unexpected delivery items, SiteLens opens a persisted `human_handoffs` ticket and writes an immutable `sha256:` receipt into `audit_ledger`.

### Why one shared SQLite truth engine

Both HTTP handlers ([`backend/app/main.py`](backend/app/main.py)) and Amber's MCP tools ([`backend/app/mcp_server.py`](backend/app/mcp_server.py)) wrap the exact same `SiteLensService` and `SiteLensStore` instances. Confirming or rejecting a human handoff from the phone browser immediately closes the ticket and writes the audited receipt that Amber reads over MCP — eliminating drift between UI state and agent state.

### Privacy scrubbing and atomic human locks

- **No worker tracking:** [`sanitizer.py`](backend/app/privacy/sanitizer.py) runs cached Haar cascades, re-encodes stripped PNGs before storage/inference, and scrubs raw PII in hints and transcripts while preserving Track 02 synthetic IDs (`RIG-LEAD-01`, `SUPT-01`, `DRIVER-ANON`).
- **Concurrency-safe idempotent resolution:** [`store.py`](backend/app/db/store.py) resolves human handoffs inside a SQLite `BEGIN IMMEDIATE` transaction keyed by `UNIQUE idempotency_key`, returning the existing `RESOLVED` receipt cleanly on duplicate clicks or agent retries without double-mutating PO counts or schedule states.

### What happens when SiteLens cannot match

- Unknown equipment tags/serials (such as `PMP-999`) return `UNMATCHED_FLAG` and open a PM flag ticket instead of hallucinating the nearest CH or GEN PO.
- Severe glare/blurry uploads (`glare_unreadable.png`, OCR confidence `0.0500`) return `AMBIGUOUS_HANDOFF` asking for a clearer photo or manual tag pick.
- Ambiguous voice walk references (`"Panel 2A or 2B"`) return `CONTAINS_AMBIGUITIES_REVIEW` locking candidates until `CONFIRM_ACTION` or `REJECT_FLAG`.

## Engine and MCP internals

[`backend/app/mcp_server.py`](backend/app/mcp_server.py) exposes **7 MCP tools** over both `stdio` and `streamable-http` (`http://127.0.0.1:8001/mcp`):

| MCP Tool | Arguments | Behavior |
| --- | --- | --- |
| `verify_site_equipment` | `project_id`, `image_path_or_b64`, `observed_zone_hint?`, `qr_text?` | Verifies nameplate vs PO line, submittal `key_specs`, and dual CAD zone pins |
| `reconcile_gate_delivery` | `project_id`, `slip_image_path_or_b64`, `po_number_hint?`, `driver_id?` | Reconciles delivered line quantities against open PO balances (`SHORT`, `OVER`, `UNEXPECTED`) |
| `process_site_walk_audio` | `project_id`, `audio_path_or_b64`, `speaker_role?` | Extracts `[mm:ss]` schedule deltas and flags ambiguous entity ties (`LP-2A`/`LP-2B`) |
| `locate_material` | `project_id`, `query_tag_or_serial` | Returns staging rack bay/shelf (`SWB-M1`) or unstaged PO delivery info + zone context |
| `get_zone_context` | `project_id`, `zone_id` | Lists staged warehouse items, expected deliveries, schedule activities, and sibling zones on sheet |
| `resolve_human_handoff` | `handoff_id`, `selected_entity_id`, `decision`, `idempotency_key`, `reviewer_role?`, `notes?` | Idempotently resolves open tickets (`CONFIRM_ACTION`, `CONFIRM_LOCATION`, `APPROVE_MATCH`, `REJECT_FLAG`) |
| `list_projects` | *(none)* | Lists indexed SQLite jobsites with zone, PO, and open handoff counts |

<details>
<summary><b>Connect Kaya Amber via MCP (stdio JSON or HTTP)</b></summary>
<br>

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

### Source & invariant map

Every guarantee in SiteLens maps directly to its audited source module and line range:

| Surface / Invariant | What it enforces | Exact source |
| --- | --- | --- |
| **Equipment & spatial matcher** | Nameplate verification, voltage/spec checks, and room/floor mismatch holds | [`spatial_checker.py` L78–L127](backend/app/engine/spatial_checker.py#L78-L127) |
| **OCR, QR, CLAHE & rotation recovery** | OpenCV QR decoding, `90°/270°` rotation, CLAHE contrast recovery, optional Gemini (`15s` deadline) | [`vision_extractor.py` L138–L356](backend/app/extractors/vision_extractor.py#L138-L356) |
| **PDF submittal & gate slip parser** | `IBM docling-parse` line-cell extraction + `pypdfium2`/`RapidOCR` scanned PDF fallback | [`pdf_extractor.py` L59–L210](backend/app/extractors/pdf_extractor.py#L59-L210) |
| **Offline Whisper + speaker diarizer** | CPU `faster-whisper-tiny.en` (`int8`) + spectral clustering (`SUPT-01`, `ELEC-LEAD-02`) | [`audio_extractor.py` L121–L361](backend/app/extractors/audio_extractor.py#L121-L361) |
| **Delivery quantity reconciliation** | Remaining-open balance math (`ordered - prev_received`) & shortage/overage variance flags | [`delivery_reconciler.py` L59–L80](backend/app/engine/delivery_reconciler.py#L59-L80) |
| **Site-walk schedule & decision mapper** | `[mm:ss]` delay deltas, decision flags, and tied candidate handoff triggers | [`sitewalk_mapper.py` L153](backend/app/engine/sitewalk_mapper.py#L153) |
| **Warehouse locator & CAD enrichment** | Rack lookup, pending-delivery PO fallback, and CAD coordinates even on ambiguous zone hits | [`warehouse_locator.py` L24–L69](backend/app/engine/warehouse_locator.py#L24-L69) |
| **Zone context & sibling zones** | Staged items nearby, incoming POs, critical path float, and sibling zones on sheet | [`zone_context.py` L10](backend/app/engine/zone_context.py#L10) |
| **Zero-hallucination gate & hash** | Clamps scores, enforces `0.78` hold threshold, and signs `sha256:` `evidence_hash` | [`confidence.py` L12–L26](backend/app/engine/confidence.py#L12-L26) |
| **Local privacy firewall** | ONNX `YuNet` + Haar face blur, lossless EXIF strip, and `spaCy` NER role scrubbing | [`sanitizer.py` L129–L272](backend/app/privacy/sanitizer.py#L129-L272) |
| **Atomic idempotent lock** | SQLite `BEGIN IMMEDIATE` + `UNIQUE idempotency_key` duplicate-click guard | [`store.py` L456](backend/app/db/store.py#L456) |
| **Dynamic `IFC4` 3D BIM twin** | Generates project `IFC4` STEP geometry via `IfcOpenShell` & inspects uploaded `.ifc` files | [`bim_ifc.py` L96–L202](backend/app/engine/bim_ifc.py#L96-L202) |
| **REST & 7-tool Amber MCP** | Shared `SiteLensService` routes (`:8000`) + Amber MCP tools (`:8001` / `stdio`) | [`main.py` L180–L438](backend/app/main.py#L180-L438) · [`mcp_server.py` L74–L180](backend/app/mcp_server.py#L74-L180) |

## Workbench UI

| Route / Component | Role |
| --- | --- |
| [`web/src/app/page.tsx`](web/src/app/page.tsx) | Landing Hero, embedded whole-site walkthrough GIF, 4-stage architecture breakdown, and FAQ |
| [`web/src/app/workbench/page.tsx`](web/src/app/workbench/page.tsx) | Dedicated interactive field workbench route |
| [`web/src/app/docs/page.tsx`](web/src/app/docs/page.tsx) | Operator instructions & 7-tool Amber MCP documentation |
| [`web/src/app/pitch/page.tsx`](web/src/app/pitch/page.tsx) | Keyboard-navigable 9-slide Track 02 Pitch Deck |
| [`SiteLensWorkbench.tsx`](web/src/components/SiteLensWorkbench.tsx) | Project selector, one-tap live sample presets, evidence verdict panel, human handoff actions, **Export NCR hold (.md)**, and **Who / When / Action** crew guidance |
| [`FieldCapture.tsx`](web/src/components/FieldCapture.tsx) | Mobile camera (`capture="environment"`), photo/`.pdf` gate slip upload (up to `25 MB`), `.wav`/`.mp3`/`.m4a` audio upload, voice dictation, and locate query tabs |
| [`SiteSpatialStage.tsx`](web/src/components/SiteSpatialStage.tsx) | Unified spatial switcher across `3D + 2D Split`, rotatable 2:1 `3D Isometric` (`SiteIsoMap`), `3D BIM (.ifc)` (`SiteBimViewer`), and `2D CAD` |
| [`SiteIsoMap.tsx`](web/src/components/SiteIsoMap.tsx) | Rotatable 4×90° 2:1 isometric multi-floor SVG map with `d3-zoom` pan/zoom, full Zoom modal, and cross-floor mismatch/route arcs |
| [`SiteBimViewer.tsx`](web/src/components/SiteBimViewer.tsx) | Browser `web-ifc` WASM + Three.js `OrbitControls` viewer loading live `IFC4` project twins or user `.ifc` uploads with software fallback |
| [`FloorplanOverlay.tsx`](web/src/components/FloorplanOverlay.tsx) | Observed vs. Specified dual CAD vector plate preview + interactive zoom modal |
| [`DeliveryDiffTable.tsx`](web/src/components/DeliveryDiffTable.tsx) | Line-by-line PO receipt bars (`ordered`, `prev_received`, `delivered`, `variance`) + one-click OS&D claim copy |
| [`ZoneContextCard.tsx`](web/src/components/ZoneContextCard.tsx) | Displays what else is staged in the zone, expected POs next, and critical schedule float |
| [`ProjectRegistryDialog.tsx`](web/src/components/ProjectRegistryDialog.tsx) | Guided **Quick-add jobsite form**, offline **Parse submittal .pdf** (`docling-parse`), starter JSON template, or raw bundle import |
| [`McpInspectorDrawer.tsx`](web/src/components/McpInspectorDrawer.tsx) | Slide-out inspector showing raw `SiteLensResponse` JSON, `sha256` hash, privacy flags, and latency/cost telemetry |

## HTTP API

Implemented in [`backend/app/main.py`](backend/app/main.py#L180-L406) with automatic OpenAPI docs at `http://127.0.0.1:8000/docs`:

| Method | Path | Role |
| --- | --- | --- |
| `GET` | `/api/v1/health` | Service status, `ocr_ready`, `projects_indexed`, and `open_handoffs` |
| `GET` | `/api/v1/projects` | List all indexed jobsites |
| `POST` | `/api/v1/projects/import` | Import custom project (`409` on reserved `SEEDED_PROJECT_IDS` or cross-project zone/PO collision) |
| `GET` | `/api/v1/project/{project_id}/overview` | Project summary, PO lines, zone index, open handoffs, and recent ledger events |
| `GET` | `/api/v1/zone/{project_id}/{zone_id}/context` | Grounded staged materials, expected POs, schedule items, and sibling zones |
| `POST` | `/api/v1/verify-equipment` (`/upload`) | Verify equipment nameplate (JSON base64/fixture or `multipart/form-data` upload) |
| `POST` | `/api/v1/reconcile-delivery` (`/upload`) | Reconcile gate delivery slip image or `.pdf` against open PO quantities |
| `POST` | `/api/v1/submittals/parse` | Parse engineering submittal `.pdf` offline (`docling-parse` + `pypdfium2` + `RapidOCR`) into tags, CSI division & specs |
| `GET` | `/api/v1/project/{project_id}/bim.ifc` | Stream dynamically generated `IFC4` BIM STEP geometry (`IfcOpenShell`) for any indexed site |
| `POST` | `/api/v1/bim/inspect` | Inspect uploaded `.ifc` STEP BIM files into storeys, spaces, and tagged MEP classes |
| `POST` | `/api/v1/process-site-walk` (`/upload`) | Process `.wav` site-walk memo or field note into schedule ledger & ambiguity flags |
| `GET` | `/api/v1/locate-material` | Query staged warehouse rack coordinates or unstaged PO delivery info |
| `POST` | `/api/v1/resolve-handoff` | Idempotently resolve an open human handoff (`CONFIRM_ACTION`, `CONFIRM_LOCATION`, `APPROVE_MATCH`, `REJECT_FLAG`) |
| `POST` | `/api/v1/demo/{scenario_id}` | Execute any seeded scenario deterministically by ID |
| `GET` | `/api/v1/floorplans/{filename}` | Serve CSP-safe vector CAD `.svg` plates (`X-Content-Type-Options: nosniff`) |
| `GET` | `/api/v1/fixtures/{filename}` | Serve seeded demo `.png` / `.wav` fixture assets safely |

## Seeded projects, storage, and data

[`backend/app/db/seed.py`](backend/app/db/seed.py#L12-L17) idempotently seeds **4 multi-sector construction sites** into SQLite WAL (`projects`, `drawing_zones`, `po_lines`, `submittals`, `schedule_activities`, `warehouse_inventory`, `human_handoffs`, `audit_ledger`):

| Project ID | Name | Location | Focus |
| --- | --- | --- | --- |
| `PROJ-HORIZON-DC1` | Project Horizon — 12MW Tier-III Data Center | San Jose, CA (Sample) | Primary demo: `CH-4B` wrong-floor hold, `PO-4422` gate shortage, `LP-2A/2B` site walk, `SWB-M1` locate |
| `PROJ-MERIDIAN-T2` | Meridian Aero — Terminal 2 Concourse | Bengaluru, IN | Airport concourse chiller plant, roof deck cooling, and terminal main switchroom |
| `PROJ-AURORA-FAB` | Aurora Semi — Cleanroom Fab 1 | Dholera, IN | ISO-5 cleanroom bay, sub-fab vacuum & exhaust hall, and bulk gas yard pad |
| `PROJ-SAHYADRI-MED` | Sahyadri Medical — ICU Wing B | Pune, IN | Level 4 surgical/ICU core and hospital standby generator pad |

All responses conform to [`schemas/sitelens_response.schema.json`](schemas/sitelens_response.schema.json). Fixture images/audio and synthetic data sources are documented in [`data/project_horizon/SOURCES.md`](data/project_horizon/SOURCES.md).

## Configuration

See [`.env.example`](.env.example) and [`backend/app/config.py`](backend/app/config.py):

| Variable | Default | Purpose |
| --- | --- | --- |
| `SITELENS_MODE` | `local` | `local` (RapidOCR `$0.00`) or `hybrid` (`gemini-3.5-flash-lite` + deterministic local fallback) |
| `GEMINI_API_KEY` | *(empty)* | Required only when `SITELENS_MODE=hybrid` |
| `GEMINI_VISION_MODEL` | `gemini-3.5-flash-lite` | Vision model for hybrid nameplate/slip extraction |
| `GEMINI_AUDIO_MODEL` | `gemini-3.5-flash-lite` | Audio model for hybrid raw `.wav` transcription |
| `SITELENS_DB_PATH` | `data/sitelens.db` | Persistent SQLite WAL database path |
| `SITELENS_CORS_ORIGINS` | `http://127.0.0.1:3000,http://localhost:3000` | Allowed frontend origins |
| `SITELENS_API_KEY` | *(unset)* | Optional Bearer auth key protecting `/api/v1/*` |
| `SITELENS_RATE_LIMIT_RPM` | `360` | Sliding-window RPM limit (`0` disables; excludes static SVGs/fixtures; returns `Retry-After` on `429`) |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:8000` | FastAPI base URL for Next.js frontend |

<details>
<summary><b>What GEMINI_API_KEY unlocks (and why default offline mode stays at $0.00)</b></summary>
<br>

SiteLens works **100% offline with `GEMINI_API_KEY=` blank** (or `SITELENS_MODE=local`). Leaving it empty triggers zero external API calls:

| Mode / Variable | What runs locally at `$0.00` | What `GEMINI_API_KEY` unlocks (`SITELENS_MODE=hybrid`) |
| --- | --- | --- |
| **Equipment & Gate Slips** | OpenCV QR + `RapidOCR` + CLAHE + `90°/270°` rotation + `IBM docling-parse` PDFs | Multimodal VLM JSON assist on tilted, glossy, or handwritten nameplates/slips (`15s` timeout, fails open to RapidOCR) |
| **Site-Walk Audio** | Local CPU `faster-whisper-tiny.en` + spectral diarizer + `.segments.json` / pasted notes | Cloud audio transcription + role-ID diarization for noisy mechanical rooms or 512 MB deployments |
| **Never touches Gemini** | **Locate**, **PO/Spec/Schedule/CAD/IFC4 matching**, **YuNet/Haar face blur**, **spaCy NER PII redaction**, **SHA-256 receipts** — always deterministic and local | *(none)* |

</details>

## Example runs and benchmarks

Executed locally via `python -m app.db.benchmark --stress` on [`PROJ-HORIZON-DC1`](data/project_horizon/project.json):

| Benchmark Scenario | Verdict | Confidence | Warm Latency | Cost |
| --- | --- | ---: | ---: | ---: |
| `ch4b_wrong_floor` | `WRONG_LOCATION_CRITICAL` | `0.9644` | `2,811 ms` | `$0.00` |
| `gen01_verified` | `VERIFIED_MATCH` | `0.9624` | `2,655 ms` | `$0.00` |
| `po4422_short_delivery` | `SHORT_SHIPMENT_HOLD` | `0.8671` | `8,336 ms` | `$0.00` |
| `glare_ambiguous` | `AMBIGUOUS_HANDOFF` | `0.0500` | `4,257 ms` | `$0.00` |
| `pmp999_unmatched` | `UNMATCHED_FLAG` | `0.2469` | `3,029 ms` | `$0.00` |
| `sitewalk_audio` (`faster-whisper-tiny.en`) | `CONTAINS_AMBIGUITIES_REVIEW` | `0.6800` | `1,860 ms` | `$0.00` |
| `locate_swb_m1` | `LOCATED` | `0.9600` | `31 ms` | `$0.00` |
| **Stress:** `rotated_90_ch4b` | `WRONG_LOCATION_CRITICAL` | `0.9481` | `2,372 ms` | `$0.00` |
| **Stress:** `low_contrast_gen01` | `VERIFIED_MATCH` | `0.9532` | `2,910 ms` | `$0.00` |
| **Stress:** `ocr_confusable_serial` (`O/0`, `l/1`) | `WRONG_LOCATION_CRITICAL` | `0.9286` | `5,725 ms` | `$0.00` |
| **Stress:** `unseen_wav_offline` (`faster-whisper`) | `CONTAINS_AMBIGUITIES_REVIEW` | `0.6800` | `2,477 ms` | `$0.00` |
| **Stress:** `unknown_equipment_zero_fp` | `UNMATCHED_FLAG` | `0.2451` | `3,703 ms` | `$0.00` |

*Unseen stress summary:* **Exact Match Rate `100%` (`5/5`) · False Positive Rate `0.0%` · Escalation Recall `100%`.**

## Optional Docker, Render, and Vercel

- **Full-Stack Docker Compose ([`docker-compose.yml`](docker-compose.yml), [`Dockerfile`](Dockerfile), [`web/Dockerfile`](web/Dockerfile)):** Spins up FastAPI (`:8000`), Amber MCP (`:8001`), and Next.js (`:3000`) in one `docker compose up --build` command sharing a persistent SQLite volume.
- **Render Blueprint ([`render.yaml`](render.yaml)):** Seeds `/app/var/sitelens.db` at image build time outside `/app/data`, sets `SITELENS_DISABLE_WHISPER=1` for 512 MB free-tier memory safety, configures `HEALTHCHECK` against `/api/v1/health`, and runs non-root `appuser`.
- **Frontend Vercel ([`web/vercel.json`](web/vercel.json)):** Deploy `web/` and set `NEXT_PUBLIC_API_URL` to your deployed FastAPI URL (adding that origin to `SITELENS_CORS_ORIGINS` on Render).

## Repository layout

```text
backend/app/    FastAPI REST (:8000), 7-tool Amber MCP (:8001), EntityLinker, PrivacySanitizer, faster-whisper + RapidOCR
backend/tests/  62 pytest tests (zero-hallucination, OCR/ASR/diarization, Docling PDF, IfcOpenShell BIM, YuNet/spaCy NER privacy, live MCP)
examples/       Standalone runnable Amber MCP stdio agent workflow demo (amber_mcp_demo.py)
web/            Next.js 15 app (/, /workbench, /docs, /pitch), 17 Vitest specs, Playwright E2E (desktop + 390px)
data/           Project Horizon JSONs, schematic CAD SVGs, synthetic test fixtures & sources log
schemas/        Shared SiteLensResponse JSON Schema contract (v1)
verify/         100x verify invariant ledger (verify/ledger.tsv) & mutation kill logs (verify/mutation/, verify/red/)
assets/         Fresh desktop, PO-4422, Locate, Docs, Pitch, Mobile, and 2x2 workflow PNGs
docker-compose.yml  Single-command api (:8000) + mcp (:8001) + web (:3000) stack
run.ps1 / run.sh    Cross-platform Windows PowerShell & macOS/Linux Bash launchers
```

---

<p align="center">
  Built for <b>Kaya AI Grand Challenge (Edition 2 · Track 02: Contextual Intelligence)</b> · <a href="LICENSE">MIT License</a><br>
  <sub>Built by <b>Team SiteLens</b> — Every site check grounded in specs, drawings, and human sign-off.</sub>
</p>
