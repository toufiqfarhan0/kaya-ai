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
