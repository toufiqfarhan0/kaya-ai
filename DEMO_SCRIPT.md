# SiteLens: Round 1 demo video script (under 5 minutes)

Prep before recording:
1. Run `.\run.ps1` (ensure `.env` has `SITELENS_MODE=hybrid` or `local`, and `http://127.0.0.1:3000/workbench` loads cleanly).
2. Keep a terminal ready to show `pytest` and MCP `stdio` output, and keep `McpInspectorDrawer` ready to expand.

---

### 0:00 – 0:35 | Hook and problem statement
- Visual: Start on Slide 2 or a split view of Project Horizon POs and drawings, then open `http://127.0.0.1:3000/workbench`.
- Say: *"On a 12MW data center build, bolting a 4-ton chiller onto Level 3 instead of Level 4 costs \$50,000 in crane rework. Amber already holds every PO, drawing, and schedule. SiteLens gives Amber eyes and ears on site so crews get cited answers in seconds."*

### 0:35 – 1:45 | Live demo 1: spatial check (`CH-4B` in Room 302)
- Action: Point at the auto-loaded **Chiller CH-4B in Room 302** result (or click that preset button).
- Show:
  - Headline banner **Critical Hold — Equipment Found on Wrong Floor** with badge `WRONG_LOCATION_CRITICAL` (`96%` confidence).
  - Side-by-side blueprint SVGs: **FOUND HERE** on `M-301 / L3-PLANT-302` compared to **SPECIFIED SPOT** on `M-401 Grid C4 / L4-PENTHOUSE-N`.
  - Citations box: `PO-4419 Line 3`, `M-401 Rev 3 Grid C4`, and exact `RapidOCR` bounding boxes.
- Say: *"With one phone photo, SiteLens reads the nameplate, blurs any worker faces before inference, links serial U26K04812 to PO-4419 Line 3, and halts installation."*

### 1:45 – 2:40 | Live demo 2: gate delivery (`PO-4422`)
- Action: Click **Gate B slip PO-4422** (`Short -2`).
- Show:
  - `SHORT_SHIPMENT_HOLD` banner with proportional receipt bars and **Copy OS&D hold** action.
  - `DeliveryDiffTable` highlighting `LUG-KIT-400A`: Open `6`, Delivered `4`, Variance **`-2`** (`SHORT`).
  - Proposed `HOLD_GATE_BOL_SIGNOFF` and `SUBMIT_OSD_CLAIM_TO_VENDOR` actions.
- Say: *"At Gate B, before anyone signs the Bill of Lading, SiteLens reconciles every slip line against open PO quantities and flags the minus-2 shortage."*

### 2:40 – 3:45 | Live demo 3: site walk and ambiguity
- Action: Click **Level 2 site-walk memo** (`Ambiguous`).
- Show:
  - `[00:09–00:16]` `ACT-204` (`+4d slip`) extracted with schedule float citation.
  - **Human Confirmation Required** box: `"Schneider panel on Level 2"` matched both `LP-2A` and `LP-2B` (`CONTAINS_AMBIGUITIES_REVIEW`).
  - Click **Confirm** on `LP-2A` to open the **HANDOFF_RESOLVED** audited handoff receipt (`New resolution` / `Idempotent replay`).
- Action (10 sec): Click **Blurry nameplate hold** (`Ask human`) and **Unknown pump PMP-999** (`No guess`) to prove conservative stops.

### 3:45 – 4:40 | Amber MCP contract inspection
- Action: Expand `Amber MCP Contract Output` (`McpInspectorDrawer`) at the bottom, and resize the browser to `390px` mobile width.
- Show: Structured `SiteLensResponse` JSON, `privacy_audit` (`person_tracking_disabled: true`), `evidence_hash` (`sha256:...`), `models_used` (`gemini-3.5-flash-lite`, `rapidocr-en-v4`), measured latency, and token cost.
- Say: *"Amber calls these 6 typed MCP tools headlessly over stdio or HTTP and receives schema-validated, source-cited JSON every run."*

### 4:40 – 5:00 | Verification close
- Show: Terminal output with `38 passed` in `pytest` (`82%` coverage) and `7/7` benchmark scenarios passing.
- Say: *"SiteLens connects a field camera and microphone directly to Amber's project records without guessing. Thank you."*
