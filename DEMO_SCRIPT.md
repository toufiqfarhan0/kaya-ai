# SiteLens: Round 1 Demo Video Script (Under 5 Minutes)

Prep before recording:
1. Run `.\run.ps1` (starts Web UI `:3000` + FastAPI `:8000`) and optionally `python -m app.mcp_server --transport streamable-http --port 8001` (or `python examples/amber_mcp_demo.py`).
2. Keep a terminal ready to show `pytest`, `python -m app.db.benchmark --stress`, and live Amber MCP `stdio` output.

---

### 0:00 – 0:35 | Hook and Problem Statement
- Visual: Start on `/pitch` Slide 2 or open `http://127.0.0.1:3000/workbench`.
- Say: *"On a 12MW data center build, bolting a 4-ton chiller onto Floor 3 instead of Floor 4 costs $50,000+ in crane rework. Amber already holds every purchase order, drawing, and schedule. SiteLens gives Amber physical eyes, ears, and a 3D map so crews get cited answers in seconds without guessing."*

### 0:35 – 1:45 | Live Demo 1: Equipment Check + 3D Twin & BIM (`CH-4B` in Room 302)
- Action: Point at the auto-loaded **Chiller CH-4B in Room 302** result.
- Show:
  - Crew verdict **Critical Hold — Equipment Found on Wrong Floor** + **What to do next (Who / When / Action)** + **Export NCR hold (.md)** button.
  - Default **`3D + 2D Split`** side-by-side view: rotatable **3D Isometric Floor Stack** with cross-floor red mismatch arc alongside **FOUND HERE (`M-301 / L3-PLANT-302`)** vs. **SPECIFIED SPOT (`M-401 Grid C4 / L4-PENTHOUSE-N`)**.
  - Click **`3D BIM (.ifc)`** to show the interactive Three.js / `web-ifc` `IFC4` 3D building twin served dynamically from `GET /api/v1/project/PROJ-HORIZON-DC1/bim.ifc`.
  - Expand **Audit receipt & technical details** to reveal `WRONG_LOCATION_CRITICAL`, `96%` confidence, local privacy status (`YuNet + Haar` blur, PII scrubbed), and `sha256` hash.
- Say: *"With one phone photo or QR code, SiteLens blurs any worker faces locally, recovers tilted or low-contrast plates via CLAHE and 90°/270° OCR, links serial U26K04812 to PO-4419 Line 3, and stops rigging before anyone bolts down on the wrong floor."*

### 1:45 – 2:40 | Live Demo 2: Gate Delivery Slip (`PO-4422`, Photo or PDF)
- Action: Click **Gate B slip PO-4422** (`2 missing`).
- Show:
  - **Gate Hold — Short Shipment Variance** banner with proportional receipt bars and **Copy OS&D hold** action.
  - `DeliveryDiffTable` highlighting `LUG-KIT-400A`: Open `6`, Delivered `4`, Variance **`-2`** (`SHORT`). Mention Gate slip also parses multi-page vendor `.pdf` packing slips offline via `IBM docling-parse` + `pypdfium2`.
- Say: *"At Gate B, before anyone signs the Bill of Lading, SiteLens reconciles photo or PDF slips line by line against open PO balances and flags the 2 missing lug kits."*

### 2:40 – 3:35 | Live Demo 3: Diarized Voice Memo, Glare Stop & Unknown Refusal
- Action: Click **Level 2 site-walk memo** (`Pick 2A or 2B`).
- Show:
  - `[00:09–00:16]` `ACT-204` (`+4d slip`) extracted from offline CPU `faster-whisper-tiny.en` + spectral speaker diarizer (`SUPT-01`, `ELEC-LEAD-02`), with `spaCy` NER PII scrubbing.
  - **Human Confirmation Required**: `"Schneider panel on Level 2"` matches both `LP-2A` and `LP-2B` (`< 0.78` confidence). Click **Confirm** on `LP-2A` (or **None of these / Flag for PM**) to emit a locked receipt (`idempotency_key` replay-safe).
- Action (10 sec): Click **Blurry nameplate hold** (`0.05` glare stop) and **Unknown pump PMP-999** (`UNMATCHED_FLAG`) to prove SiteLens never fabricates a PO.

### 3:35 – 4:30 | Live Demo 4: Locate Rack (`SWB-M1`), Custom Project + Submittal PDF, & Mobile
- Action: Switch to **Locate** → click `SWB-M1` to show `WH-RACK-B04`, install destination, cross-floor 3D route, and **What else is here & planned next** (`ZoneContextCard`).
- Action: Open **Import project** → show **Quick-add jobsite form** + **Parse submittal .pdf** (`docling-parse`), and switch between the 4 seeded sites (`Horizon`, `Meridian Terminal 2`, `Aurora Cleanroom Fab`, `Sahyadri ICU`).
- Action: Expand **Amber MCP Contract Output** drawer and resize browser to `390px` mobile width (`0px` overflow).

### 4:30 – 5:00 | Amber MCP + Rigor Close
- Show: Terminal running `python examples/amber_mcp_demo.py` (all **7 MCP tools**), `pytest` (**60 passed**), `vitest` (**17 passed**), Playwright (**2 passed**), `python -m app.db.benchmark --stress` (**7/7 + 5/5 stress, 0% FP**), and `100x verify status` (**7/7 invariants hold**).
- Say: *"SiteLens connects every site photo, PDF slip, and voice memo directly to Amber's project records and 3D twin—with zero guesswork. Thank you."*
