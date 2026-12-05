# SiteLens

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

> **"Chiller CH-4B is bolted down in Room 302. Wait — Drawing M-401 puts it on Level 4."**<br>
> By the time someone cross-checks six PDFs, the submittal, and the PO line, the crane is gone and rework costs **\$50,000+** plus weeks of schedule slip.

Amber already holds every office record on a construction job — every purchase order, submittal, drawing sheet, delivery log, and schedule activity. What Amber cannot do is see the job site. People on site *can* see what is in front of them, but they rarely have time to dig across half a dozen systems before signing a delivery slip or craning equipment onto a pad.

That’s why we built **SiteLens** for **Kaya AI Grand Challenge: The Dawn of Superintelligence (Edition 2) — Track 02: Contextual Intelligence**: snap an equipment nameplate, delivery packing slip, or site-walk voice memo (or send it straight through Kaya Amber’s **7-tool MCP server**) — get a cited **match, wrong-floor hold, gate shortage diff, or human review gate** in seconds, with zero guessed POs.

Local Workbench: [`/workbench`](http://127.0.0.1:3000/workbench) · Docs & MCP: [`/docs`](http://127.0.0.1:3000/docs) · Pitch: [`/pitch`](http://127.0.0.1:3000/pitch) · API Health: [`/api/v1/health`](http://127.0.0.1:8000/api/v1/health). Clone this repo and follow [Quick start](#quick-start) to run the full stack offline in `$0.00` local mode.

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
  - [What the field operator does](#what-the-field-operator-does)
  - [Verification lifecycle](#verification-lifecycle)
  - [Why one shared SQLite truth engine](#why-one-shared-sqlite-truth-engine)
  - [Privacy scrubbing and atomic human locks](#privacy-scrubbing-and-atomic-human-locks)
  - [What happens when SiteLens cannot match](#what-happens-when-sitelens-cannot-match)
- [Engine and MCP internals](#engine-and-mcp-internals)
- [Workbench UI](#workbench-ui)
- [HTTP API](#http-api)
- [Seeded projects, storage, and data](#seeded-projects-storage-and-data)
- [Configuration](#configuration)
- [Example runs and benchmarks](#example-runs-and-benchmarks)
- [Optional Docker, Render, and Vercel](#optional-docker-render-and-vercel)
- [Repository layout](#repository-layout)

## What it is

SiteLens is **Amber’s contextual eyes and ears on the job site**. Think of it in simple terms: Amber knows procurement spreadsheets, while SiteLens reads physical site evidence (nameplates, packing slips, audio memos, staging tags) and ties them to project truth without fabricating answers. Every inspection returns a strict `SiteLensResponse` contract:

- a clear verdict (`VERIFIED_MATCH`, `WRONG_LOCATION_CRITICAL`, `SHORT_SHIPMENT_HOLD`, `CONTAINS_AMBIGUITIES_REVIEW`, `LOCATED`, `AMBIGUOUS_HANDOFF`, or `UNMATCHED_FLAG`)
- cited PO lines, CAD sheets & grid pins, submittal requirements (`key_specs`), and exact OCR / `[mm:ss]` audio evidence
- nearby **Zone Context** (*what else is staged here, expected POs next, and critical schedule float*)
- plain-English **Who / When / Action** crew guidance
- a `PrivacyAudit` receipt (Haar face blur count, EXIF stripping, PII role-token redaction) and deterministic `sha256:` `evidence_hash`

SiteLens is not a thin VLM wrapper around an ungrounded prompt. An offline OCR + privacy pipeline (`OpenCV` + `RapidOCR`, plus optional `gemini-3.5-flash-lite` hybrid mode) extracts signals locally, while a closed-world SQLite engine (`EntityLinker`) refuses to guess below `0.78` confidence or when candidates tie — exposing the exact same service over REST (`:8000`) and a **7-tool MCP server** (`:8001/mcp` or `stdio`).

## Who it is for

- **Field Superintendents & MEP Foremen** — snap an equipment nameplate from a phone camera before bolting or craning it in, and verify it against the exact PO line, submittal, and CAD floorplate.
- **Receiving Clerks & Warehouse Leads** — photograph a paper packing slip at the gate to catch `-2` short shipments before signing the BOL, or locate staged pallets (`SWB-M1`) and see what else shares the bay.
- **Project Managers & Commissioning Leads** — convert site-walk voice memos into timestamped schedule updates and human-gated disambiguations (`LP-2A` vs `LP-2B`).
- **Kaya Amber (Autonomous Procurement Agent)** — invoke SiteLens over MCP (`verify_site_equipment`, `reconcile_gate_delivery`, `process_site_walk_audio`, `locate_material`, `get_zone_context`, `resolve_human_handoff`, `list_projects`) so Amber acts on grounded site context rather than waiting for manual spreadsheets.
- **Hackathon Judges & Evaluators** — test both seeded **Live Samples Category** checks and arbitrary phone or Google Images photos via a 15-second zero-JSON **Quick-add jobsite form**.

## Track 02

This project is built for **Track 02: Contextual Intelligence** (*knowing what is happening on the physical site: what was said, what is there, and where things are*). The challenge is not building another generic dashboard — it is building an agent Amber can trust before a crew bolts down a chiller on the wrong floor or signs off a short truck.

How SiteLens maps directly to Track 02 requirements:

- **Is this the right thing, in the right place?** Nameplate OCR extracts model/serial/tag (`CH-4B`, `U26K04812`) and checks it against `po_lines`, `submittals`, and `drawing_zones` (`M-301` Observed vs `M-401` Specified).
- **What was decided?** Site-walk audio memos extract `[mm:ss]` schedule slips and pause cleanly when a corridor/panel tag (`LP-2A` vs `LP-2B`) is ambiguous.
- **Where is it, and what is around it?** `locate_material` and `get_zone_context` surface laydown rack coordinates, unstaged PO fallbacks, scheduled activities, critical float (`float_days`), and sibling CAD zones on the same sheet.
- **What should happen next?** Every result produces concrete **Who / When / Action** steps plus one-click OS&D claim summaries or crew holds.
- **Strict Track 02 privacy & non-hallucination rules:** OpenCV face blurring + EXIF byte stripping + PII-to-role-token scrubbing (`SUPT-01`, `RIG-LEAD-01`, `DRIVER-ANON`) ensure zero real-person tracking; unknown items (`PMP-999`) or blurry glare (`0.05` confidence) trigger `UNMATCHED_FLAG` / `NEEDS_HUMAN_REVIEW` rather than guessing.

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

| Level 4 Penthouse (`M-401 Grid C4` · `CH-4B`) | Gate B Receiving Courtyard (`PO-4422`) |
| :---: | :---: |
| ![Level 4 North Penthouse Mechanical Bay](web/public/images/chiller-bay-warm.jpg) | ![Gate B Receiving Bay](web/public/images/gate-receiving-daylight.jpg) |

| Level 2 Electrical Room (`E-201` · `LP-2A`/`2B`) | North Generator Yard Pad (`YARD-01` · `GEN-01`) |
| :---: | :---: |
| ![Level 2 Electrical Panel Room](web/public/images/electrical-panel-room-warm.jpg) | ![North Generator Yard Pad 01](web/public/images/generator-yard-warm.jpg) |

</details>

## How anyone can use it

SiteLens supports **two ways to evaluate** with any `PNG`, `JPEG`, `WEBP`, or `MPO` upload (up to `10 MB`) or synthetic `.wav` recording (up to `25 MB`):

1. **Test immediately with Live Samples (`Project Horizon` & 3 sibling jobsites):** Open [`/workbench`](http://127.0.0.1:3000/workbench), switch between all 4 indexed projects (`PROJ-HORIZON-DC1`, `PROJ-MERIDIAN-T2`, `PROJ-AURORA-FAB`, `PROJ-SAHYADRI-MED`), and click any one-tap preset (**Chiller CH-4B in Room 302**, **Gate B slip PO-4422**, **Level 2 site-walk memo**, **Generator GEN-01**, **Blurry nameplate**, **Unknown pump PMP-999**) — or run **Locate (`SWB-M1` / `LP-2A`)**.
2. **Test real photos from a phone camera or Google Images:** Search Google Images for e.g. `"Trane chiller nameplate"`, `"Caterpillar generator nameplate"`, `"HVAC data plate"`, or `"construction packing slip example"`, then pick either path:
   - **Upload onto Project Horizon (see zero-hallucination refusal):** If the photo's serial or tag is absent from Project Horizon's SQLite POs, SiteLens refuses to fabricate a match and flags `Unknown Equipment — Flag for PM` (`UNMATCHED_FLAG`).
   - **Test end-to-end with your own site (`+ Import project → Quick-add jobsite form`):** Enter the equipment tag, model/serial, and target room from your Google/camera photo into the 15-second guided form (no JSON required), switch to your new project, and upload the photo — SiteLens returns `VERIFIED_MATCH` when the room matches, or fires **`WRONG_LOCATION_CRITICAL`** if you pass a wrong room hint!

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
- **Zero-JSON project onboarding:** import a custom construction site using the guided **Quick-add jobsite form**, starter template, or `.json` file

</td>
<td>

- **7 identical MCP tools + REST endpoints:** `verify_site_equipment`, `reconcile_gate_delivery`, `process_site_walk_audio`, `locate_material`, `resolve_human_handoff`, `get_zone_context`, and `list_projects` (`stdio` & `streamable-http` on `:8001/mcp`)
- **Closed-world SQLite linking:** searches strictly inside the active project’s indexed PO lines, submittals, schedules, and drawings — unknown items (`PMP-999`) return `UNMATCHED_FLAG` instead of inventing a PO
- **Local privacy filter:** OpenCV Haar frontal + profile face blur, lossless EXIF byte stripping, and name/email/phone scrubbing to role tokens (`SUPT-01`, `ELEC-LEAD-02`, `DRIVER-ANON`)
- **Explicit `0.78` escalation gate:** low OCR readability (`0.05` on glare), unexpected items (`ocr < 0.85`), or tied panel scores lock at `NEEDS_HUMAN_REVIEW`
- **Atomic audit receipts:** every run emits SHA-256 `evidence_hash`, model latency/cost telemetry, and `UNIQUE idempotency_key` replay protection (`CONFIRM_ACTION`, `CONFIRM_LOCATION`, `APPROVE_MATCH`, or `REJECT_FLAG`)

</td>
</tr>
</table>

## Important links

| | |
| --- | --- |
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
| **RapidOCR ONNX** | Offline OCR extraction (`rapidocr-onnxruntime`) for nameplates and paper packing slips at `$0.00 / run`. |
| **Google Gemini (Optional)** | Hybrid multimodal VLM / audio transcription fallback (`gemini-3.5-flash-lite`) with hard latency timeout and deterministic local fallback. |
| **OpenCV Haar + PrivacySanitizer** | Local frontal + profile face blurring (`cv2`), PNG re-encoding to strip EXIF metadata, and regex/role-token PII scrubbing. |
| **SQLite WAL** | Persistent closed-world ground-truth store (`projects`, `drawing_zones`, `po_lines`, `submittals`, `schedule_activities`, `warehouse_inventory`, `human_handoffs`, `audit_ledger`). |
| **Next.js 15 + React 19 + Tailwind** | Responsive mobile-first (`390px` + desktop) field workbench, interactive dual-sheet SVG pin zoom modal, `/docs`, and 9-slide `/pitch` deck. |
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
.\run.ps1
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

SiteLens treats trustworthiness as a testable invariant, not a marketing claim. Four domain invariants in [`verify/ledger.tsv`](verify/ledger.tsv) cover core matching math, human handoff idempotency, PII sanitization, and strict zone isolation — backed by pytest suites, mutation tests in [`verify/mutation/`](verify/mutation/), frontend Vitest specs, and real Chromium Playwright E2E checks.

### By the numbers

<table>
<tr>
<td align="center" width="25%"><h2>22–60 ms</h2>for SQLite zone context & material locate; <code>1.86–3.97 s</code> warm local OCR<br><sub><code>ocr_ready: true</code> at startup · <code>$0.00 / run</code></sub></td>
<td align="center" width="25%"><h2>7 / 7</h2><b>Live Samples Category</b> scenarios pass end-to-end across vision, slip, audio & rack locate<br><sub><code>python -m app.db.benchmark</code></sub></td>
<td align="center" width="25%"><h2>&lt; 0.78</h2>auto-hold confidence threshold; <code>0</code> fabricated POs on unknown/glare gear<br><sub><code>0.05</code> glare · <code>0.2469</code> unknown · <code>0.68</code> walkdown</sub></td>
<td align="center" width="25%"><h2>48 + 14 + 2</h2><code>pytest</code>, <code>vitest</code>, and Playwright E2E specs + <code>4/4</code> verified invariants hold<br><sub><code>mypy --strict</code> 25 files · <code>0</code> sloplint fails</sub></td>
</tr>
</table>

### Judge the gate in 90 seconds

Four invariants verified in [`verify/ledger.tsv`](verify/ledger.tsv):

| Invariant / Liveness | Covers | Proof File |
| --- | --- | --- |
| `core-zero-hallucination-invariants` | `delivery_reconciler.py`, `entity_linker.py`, `confidence.py`, `spatial_checker.py` | [`verify/mutation/core-zero-hallucination-invariants.txt`](verify/mutation/core-zero-hallucination-invariants.txt) |
| `handoff-idempotent-liveness` | `warehouse_locator.py`, `store.py` | [`verify/mutation/handoff-idempotent-liveness.txt`](verify/mutation/handoff-idempotent-liveness.txt) |
| `privacy-sanitizer-no-raw-pii` | `sanitizer.py`, `sitewalk_mapper.py` | [`verify/mutation/privacy-sanitizer-no-raw-pii.txt`](verify/mutation/privacy-sanitizer-no-raw-pii.txt) |
| `zone-context-grounding` | `zone_context.py` | [`verify/mutation/zone-context-grounding.txt`](verify/mutation/zone-context-grounding.txt) |

Run the entire backend + frontend verification suite yourself:

```powershell
# Backend lint, strict types (25 files), 48 tests, and 7-scenario benchmark
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m ruff check backend/app backend/tests
.\.venv\Scripts\python.exe -m mypy backend/app --strict
.\.venv\Scripts\python.exe -m pytest backend/tests -v
.\.venv\Scripts\python.exe -m app.db.benchmark

# Frontend types, lint (0 warnings), 14 Vitest specs, Next build, & Playwright E2E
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

- **Offline audio transcription (`local` mode):** Raw `.wav` audio recordings without a companion `.segments.json` transcript or `GEMINI_API_KEY` (`SITELENS_MODE=hybrid`) cannot be transcribed locally offline. Instead of fabricating speech text, SiteLens flags `NEEDS_HUMAN_REVIEW` and guides the user to dictate via browser speech-to-text, pick a sample preset, or add a Gemini key.
- **Vector floorplan SVGs are schematic demo plates:** Seeded drawings (`E-201.svg`, `M-301.svg`, `M-401.svg`, `YARD-01.svg`) are parametric architectural plates built specifically for the demo projects, not proprietary DWG/Revit exports.
- **Single-node SQLite persistence by default:** Ideal for local demos and single-container deployment; multi-region hosted fleets would swap SQLite WAL (`backend/app/db/store.py`) for Postgres.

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
    priv["PrivacySanitizer<br/>Haar blur · EXIF strip · PII scrub"] --> ext["Extractors<br/>RapidOCR · Gemini fallback"] --> link["EntityLinker<br/>SQLite PO · Spec · CAD · Zone"] --> gate{"conf ≥ 0.78<br/>& unique?"}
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
  API->>OCR: extract nameplate text + bboxes (~2.4s warm CPU)
  OCR-->>API: CH-4B, Trane CGAM-120, S/N U26K04812, 480V (ocr=0.98)
  API->>DB: lookup serial/tag -> PO-4419 L3, SUB-2301 specs, M-401 + zone context
  DB-->>API: Location mismatch (L3-PLANT-302 vs L4-PENTHOUSE-N)
  API-->>Crew: WRONG_LOCATION_CRITICAL · conf 0.9644 · Hold before bolting · SHA-256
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

## Workbench UI

| Route / Component | Role |
| --- | --- |
| [`web/src/app/page.tsx`](web/src/app/page.tsx) | Plain-English Landing Hero, embedded whole-site walkthrough GIF, 4-stage architecture breakdown, and FAQ |
| [`web/src/app/workbench/page.tsx`](web/src/app/workbench/page.tsx) | Dedicated interactive field workbench route |
| [`web/src/app/docs/page.tsx`](web/src/app/docs/page.tsx) | Operator instructions & 7-tool Amber MCP documentation |
| [`web/src/app/pitch/page.tsx`](web/src/app/pitch/page.tsx) | Keyboard-navigable 9-slide Track 02 Pitch Deck |
| [`SiteLensWorkbench.tsx`](web/src/components/SiteLensWorkbench.tsx) | Project selector, one-tap live sample presets, evidence verdict panel, human handoff actions, and **Who / When / Action** crew guidance |
| [`FieldCapture.tsx`](web/src/components/FieldCapture.tsx) | Mobile camera (`capture="environment"`), drag-drop photo/slip upload, `.wav` upload, browser voice dictation, and locate query tabs |
| [`FloorplanOverlay.tsx`](web/src/components/FloorplanOverlay.tsx) | Observed vs. Specified dual CAD vector plate preview + interactive zoom modal |
| [`DeliveryDiffTable.tsx`](web/src/components/DeliveryDiffTable.tsx) | Line-by-line PO receipt bars (`ordered`, `prev_received`, `delivered`, `variance`) + one-click OS&D claim copy |
| [`ZoneContextCard.tsx`](web/src/components/ZoneContextCard.tsx) | Displays what else is staged in the zone, expected POs next, and critical schedule float |
| [`ProjectRegistryDialog.tsx`](web/src/components/ProjectRegistryDialog.tsx) | Guided **Quick-add jobsite form** (no JSON needed), starter JSON template, or raw bundle import |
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
| `POST` | `/api/v1/reconcile-delivery` (`/upload`) | Reconcile gate delivery slip against open PO quantities |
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
| `SITELENS_RATE_LIMIT_RPM` | `120` | Sliding-window RPM limit (`0` disables; returns `Retry-After` on `429`) |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:8000` | FastAPI base URL for Next.js frontend |

## Example runs and benchmarks

Executed locally via `python -m app.db.benchmark` on [`PROJ-HORIZON-DC1`](data/project_horizon/project.json):

| Benchmark Scenario | Verdict | Confidence | Warm Latency | Cost |
| --- | --- | ---: | ---: | ---: |
| `ch4b_wrong_floor` | `WRONG_LOCATION_CRITICAL` | `0.9644` | `2,430 ms` | `$0.00` |
| `gen01_verified` | `VERIFIED_MATCH` | `0.9624` | `1,861 ms` | `$0.00` |
| `po4422_short_delivery` | `SHORT_SHIPMENT_HOLD` | `0.8671` | `3,974 ms` | `$0.00` |
| `glare_ambiguous` | `AMBIGUOUS_HANDOFF` | `0.0500` | `396 ms` | `$0.00` |
| `pmp999_unmatched` | `UNMATCHED_FLAG` | `0.2469` | `2,199 ms` | `$0.00` |
| `sitewalk_audio` (`LP-2A`/`2B`) | `CONTAINS_AMBIGUITIES_REVIEW` | `0.6800` | `2 ms` | `$0.00` |
| `locate_swb_m1` | `LOCATED` | `0.9600` | `39 ms` | `$0.00` |

## Optional Docker, Render, and Vercel

- **Backend Docker / Render ([`Dockerfile`](Dockerfile), [`render.yaml`](render.yaml)):** Seeds `/app/var/sitelens.db` at image build time outside `/app/data`, configures `HEALTHCHECK` against `/api/v1/health`, runs non-root `appuser`, and exposes FastAPI via `uvicorn` with `--proxy-headers`.
- **Frontend Vercel ([`web/vercel.json`](web/vercel.json)):** Deploy the `web/` directory as a Next.js 15 app and set `NEXT_PUBLIC_API_URL` to your deployed FastAPI URL (adding that origin to `SITELENS_CORS_ORIGINS` on Render).

## Repository layout

```text
backend/app/    FastAPI REST (:8000), 7-tool Amber MCP (:8001), EntityLinker, PrivacySanitizer, SQLite store
backend/tests/  48 pytest tests (zero-hallucination, Track 02 upgrades, privacy/idempotency, live MCP)
web/            Next.js 15 app (/, /workbench, /docs, /pitch), 14 Vitest specs, Playwright E2E (desktop + 390px)
data/           Project Horizon JSONs, schematic CAD SVGs, synthetic test fixtures & sources log
schemas/        Shared SiteLensResponse JSON Schema contract (v1)
verify/         100x verify invariant ledger (verify/ledger.tsv) & mutation kill logs (verify/mutation/, verify/red/)
assets/         Fresh desktop, PO-4422, Locate, Docs, Pitch, Mobile, and 2x2 workflow PNGs
Dockerfile      Containerized FastAPI + seeded SQLite backend
render.yaml     Render Blueprint configuration for sitelens-api
run.ps1         Single-command Windows launcher for FastAPI + Next.js
```

---

<p align="center">
  Built for <b>Kaya AI Grand Challenge (Edition 2 · Track 02: Contextual Intelligence)</b> · <a href="LICENSE">MIT License</a><br>
  <sub>Built by <b>Team SiteLens</b> — Every site check grounded in specs, drawings, and human sign-off.</sub>
</p>
